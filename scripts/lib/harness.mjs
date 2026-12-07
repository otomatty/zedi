import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const require = createRequire(import.meta.url);
const root = join(import.meta.dirname, "../..");

// 事前に build が必要。
export function startWorker(port) {
  const persistTo = join(root, ".wrangler/runs", `${port}-${Date.now()}`);
  mkdirSync(persistTo, { recursive: true });
  execFileSync(
    "bunx",
    ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", persistTo],
    {
      cwd: root,
      stdio: "ignore",
    },
  );
  const child = spawn(
    "bunx",
    [
      "wrangler",
      "dev",
      "-c",
      "wrangler.jsonc",
      "-c",
      "wrangler.test-idp.jsonc",
      "--port",
      String(port),
      "--ip",
      "127.0.0.1",
      "--inspector-port",
      "0",
      "--persist-to",
      persistTo,
      // The measurement scripts seed pages, whatever `.dev.vars` says.
      "--var",
      "ENVIRONMENT:development",
    ],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
  );
  return new Promise((resolve, reject) => {
    let log = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`wrangler dev did not start:\n${log}`));
    }, 60_000);
    const onData = (chunk) => {
      log += String(chunk);
      if (log.includes("Ready on")) {
        clearTimeout(timer);
        resolve(child);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => reject(new Error(`wrangler dev exited (${code}):\n${log}`)));
  });
}

export function testIdpPassword() {
  if (process.env.TEST_IDP_PASSWORD) return process.env.TEST_IDP_PASSWORD;
  const vars = readFileSync(join(root, ".dev.vars"), "utf8");
  const line = vars.split("\n").find((l) => l.startsWith("TEST_IDP_PASSWORD="));
  if (!line) throw new Error("TEST_IDP_PASSWORD is not set (copy .dev.vars.example to .dev.vars)");
  return line.slice("TEST_IDP_PASSWORD=".length).trim();
}

function storeCookies(jar, res) {
  for (const header of res.headers.getSetCookie()) {
    const pair = header.split(";")[0];
    const index = pair.indexOf("=");
    const value = pair.slice(index + 1);
    if (value === "" || /max-age=0/i.test(header)) jar.delete(pair.slice(0, index));
    else jar.set(pair.slice(0, index), value);
  }
}

const cookieHeader = (jar) => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");

// 認証アプリの秘密鍵と最後に使った 30 秒の区間(メールアドレスごと)。
const authenticators = new Map();

export function rememberAuthenticator(email, secret, step = Math.floor(Date.now() / 30_000)) {
  authenticators.set(email, { secret: secret.replace(/\s+/g, ""), lastStep: step });
}

// 認証アプリのコードは 1 回しか使えないので、使用済みなら次の 30 秒の区間まで待つ。
export async function nextTotpCode(email) {
  const app = authenticators.get(email);
  if (!app) throw new Error(`no authenticator app registered for ${email}`);
  let step = Math.floor(Date.now() / 30_000);
  if (step <= app.lastStep) {
    await sleep((app.lastStep + 1) * 30_000 - Date.now() + 50);
    step = app.lastStep + 1;
  }
  app.lastStep = step;
  return createOTP(base32.decode(app.secret)).hotp(step);
}

export function totpCodeNow(secret) {
  return createOTP(base32.decode(secret.replace(/\s+/g, ""))).hotp(Math.floor(Date.now() / 30_000));
}

async function postSecondFactor(base, jar, path, body) {
  const res = await fetch(`${base}/api/second-factor${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, cookie: cookieHeader(jar) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`second factor ${path} failed: ${res.status}`);
  storeCookies(jar, res);
  return res.json();
}

// `email` は `@test.zedi-note.app` に限る。初回は認証アプリを登録し、以後はその次のコードを入力する。
export async function signInViaApi(base, email) {
  const jar = new Map();
  const start = await fetch(`${base}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base },
    body: JSON.stringify({ provider: "test-idp", callbackURL: "/notes" }),
  });
  if (!start.ok) throw new Error(`sign-in start failed: ${start.status}`);
  storeCookies(jar, start);
  const { url } = await start.json();
  const authorize = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password: testIdpPassword() }).toString(),
    redirect: "manual",
  });
  if (authorize.status !== 302) throw new Error(`test IdP sign-in failed: ${authorize.status}`);
  const callback = await fetch(authorize.headers.get("location"), {
    headers: { cookie: cookieHeader(jar) },
    redirect: "manual",
  });
  storeCookies(jar, callback);
  if (!cookieHeader(jar).includes("session_token")) {
    throw new Error("no session cookie after the callback");
  }
  if (authenticators.has(email)) {
    await postSecondFactor(base, jar, "/totp/verify", { code: await nextTotpCode(email) });
  } else {
    const { secret } = await postSecondFactor(base, jar, "/totp/enrollment", {});
    const step = Math.floor(Date.now() / 30_000);
    await postSecondFactor(base, jar, "/totp/enrollment/confirm", {
      code: await totpCodeNow(secret),
    });
    rememberAuthenticator(email, secret, step);
  }
  return cookieHeader(jar);
}

export async function addSessionCookies(context, base, cookieHeader) {
  const { hostname } = new URL(base);
  await context.addCookies(
    cookieHeader.split("; ").map((pair) => {
      const index = pair.indexOf("=");
      return {
        name: pair.slice(0, index),
        value: pair.slice(index + 1),
        domain: hostname,
        path: "/",
      };
    }),
  );
}

// `CHROMIUM_PATH` で、Playwright の版に合うダウンロードがないときも既存のブラウザを使える。
export function launchBrowser() {
  const { chromium } = require("playwright");
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
}
