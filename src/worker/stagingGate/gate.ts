import { STAGING_GATE_ERROR, STAGING_GATE_PATH } from "../../shared/stagingGate";
import type { Env } from "../env";
import { isWorkerRoute } from "../workerRoutes";
import { readGateConfig } from "./config";
import { issueToken, matchesPassphrase, TOKEN_MAX_AGE, verifyToken } from "./token";

const COOKIE_NAME = "__Host-zedi-staging-gate";
const gateHeaders = { "cache-control": "no-store", "x-robots-tag": "noindex" };

function denied(): Response {
  return Response.json({ error: STAGING_GATE_ERROR }, { status: 401, headers: gateHeaders });
}

async function submit(request: Request, secret: string, now: number): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const passphrase = form?.get("passphrase");
  if (typeof passphrase !== "string" || !(await matchesPassphrase(passphrase, secret))) {
    return denied();
  }

  const token = await issueToken(secret, now);
  return new Response(null, {
    status: 204,
    headers: {
      ...gateHeaders,
      "set-cookie": `${COOKIE_NAME}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${TOKEN_MAX_AGE}`,
    },
  });
}

// ASSETS の応答のヘッダーは変更できないことがあるので、作り直して付ける。
async function serveAsset(assets: Pick<Fetcher, "fetch">, request: Request): Promise<Response> {
  const response = await assets.fetch(request);
  const headers = new Headers(response.headers);
  headers.set("x-robots-tag", "noindex");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
    webSocket: response.webSocket,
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

/** `now` は UNIX 秒。 */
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
  if (request.method === "POST" && url.pathname === STAGING_GATE_PATH) {
    return submit(request, config.secret, time);
  }
  const passed = await hasPass(request, config.secret, time);
  if (isWorkerRoute(url.pathname)) {
    // `/` は Worker が /notes へ飛ばすだけなので、通行証がなくても通す。
    return passed || url.pathname === "/" ? next() : denied();
  }
  return env.ASSETS ? serveAsset(env.ASSETS, request) : next();
}
