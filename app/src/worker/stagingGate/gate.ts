import type { Env } from "../env";
import { isWorkerRoute } from "../workerRoutes";
import { readGateConfig } from "./config";
import { GATE_PATH, renderGatePage } from "./page";
import { issueToken, matchesPassphrase, TOKEN_MAX_AGE, verifyToken } from "./token";

const COOKIE_NAME = "__Host-zedi-staging-gate";
const gateHeaders = { "cache-control": "no-store", "x-robots-tag": "noindex" };

function gatePage(next: string, incorrect = false): Response {
  return new Response(renderGatePage(next, incorrect), {
    status: 401,
    headers: { ...gateHeaders, "content-type": "text/html; charset=utf-8" },
  });
}

function safeNext(value: string | File | null, base: URL): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value)) return "/";
  // URL normalization can change the host or introduce a leading double slash.
  // URL を正規化すると、ホストが変わったり先頭が二重スラッシュになったりすることがある。
  const target = new URL(value, base);
  if (
    target.origin !== base.origin ||
    target.pathname.startsWith("//") ||
    target.pathname === GATE_PATH
  ) {
    return "/";
  }
  return value;
}

async function submit(request: Request, url: URL, secret: string, now: number): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const next = safeNext(form?.get("next") ?? null, url);
  const passphrase = form?.get("passphrase");
  if (typeof passphrase !== "string" || !(await matchesPassphrase(passphrase, secret))) {
    return gatePage(next, true);
  }

  const token = await issueToken(secret, now);
  return new Response(null, {
    status: 303,
    headers: {
      ...gateHeaders,
      location: new URL(next, url).href.slice(url.origin.length),
      "set-cookie": `${COOKIE_NAME}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${TOKEN_MAX_AGE}`,
    },
  });
}

function readCookie(request: Request): string | undefined {
  const prefix = COOKIE_NAME + "=";
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

async function hasPass(request: Request, secret: string, now: number): Promise<boolean> {
  const cookie = readCookie(request);
  if (cookie && (await verifyToken(cookie, secret, now))) return true;
  const passphrase = request.headers.get("x-staging-gate");
  return passphrase !== null && (await matchesPassphrase(passphrase, secret));
}

/**
 * Authenticate staging requests before calling the app or serving static assets.
 * アプリの呼び出しや静的ファイルの配信に先立って、ステージングのリクエストを認証する。
 *
 * @param now - Current UNIX time in seconds. / 現在の UNIX 時刻（秒）。
 */
export async function withStagingGate(
  request: Request,
  env: Pick<Env, "STAGING_GATE" | "STAGING_GATE_SECRET"> & { ASSETS?: Pick<Fetcher, "fetch"> },
  next: () => Response | Promise<Response>,
  now?: number,
): Promise<Response> {
  const config = readGateConfig(env);
  if (config.state === "off") return next();
  if (config.state === "misconfigured") {
    return new Response("staging gate is not configured", { status: 503, headers: gateHeaders });
  }

  const url = new URL(request.url);
  const time = now ?? Date.now() / 1000;
  if (request.method === "POST" && url.pathname === GATE_PATH) {
    return submit(request, url, config.secret, time);
  }
  if (await hasPass(request, config.secret, time)) {
    if (isWorkerRoute(url.pathname) || !env.ASSETS) return next();
    return env.ASSETS.fetch(request);
  }
  if (
    request.method === "GET" &&
    request.headers.get("accept")?.toLowerCase().includes("text/html")
  ) {
    return gatePage(safeNext(url.pathname + url.search, url));
  }
  return Response.json({ error: "staging_gate" }, { status: 401, headers: gateHeaders });
}
