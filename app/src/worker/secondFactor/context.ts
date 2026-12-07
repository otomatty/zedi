import type { Context } from "hono";
import { getAuth } from "../auth";
import type { Env } from "../env";
import { hashRecoveryCode } from "./recoveryCodes";
import type { CurrentSession } from "./session";
import { recentlyVerified } from "./state";
import * as store from "./store";

export type SecondFactorEnv = { Bindings: Env; Variables: { current: CurrentSession } };
export type SecondFactorContext = Context<SecondFactorEnv>;

/** JSON のオブジェクト以外は `{}` として扱い、検証側で 400 にする。 */
export async function readJsonObject(c: SecondFactorContext): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  return typeof body === "object" && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

export const hashAll = async (codes: string[]): Promise<string[]> =>
  (await Promise.all(codes.map(hashRecoveryCode))) as string[];

export async function limitAttempts(c: SecondFactorContext): Promise<Response | null> {
  const reserved = await store.reserveAttempt(c.env.DB, c.get("current").user.id, Date.now());
  if (reserved.allowed) return null;
  c.header("retry-after", String(Math.ceil(reserved.retryAfterMs / 1000)));
  return c.json({ error: "too_many_attempts" }, 429);
}

/** 5 分以内に 2 段階目を通ったセッションが要る。Cookie キャッシュではなく D1 から読む。 */
export async function requireRecentSecondFactor(c: SecondFactorContext): Promise<Response | null> {
  const { state, sessionId } = c.get("current");
  if (state !== "verified") return c.json({ error: "second_factor_required" }, 403);
  const at = await store.secondFactorAt(c.env.DB, sessionId);
  if (!recentlyVerified(at, Date.now())) return c.json({ error: "reverification_required" }, 403);
  return null;
}

/** 最初の 1 つはまだ確認方法がないときだけ Google のみで登録できる。以降は 5 分以内に 2 段階目を通った D1 上のセッションが要る(409 `already_enrolled` / 403 `reverification_required`)。 */
export async function enrollmentGate(
  c: SecondFactorContext,
): Promise<{ firstFactor: boolean } | Response> {
  const { user, sessionId, state } = c.get("current");
  if (!(await store.hasFactor(c.env.DB, user.id))) return { firstFactor: true };
  if (state !== "verified") return c.json({ error: "already_enrolled" }, 409);
  const at = await store.secondFactorAt(c.env.DB, sessionId);
  if (!recentlyVerified(at, Date.now())) return c.json({ error: "reverification_required" }, 403);
  return { firstFactor: false };
}

/** Cookie キャッシュ(ゲートが読む)にもすぐ反映するため、D1 から読み直す。 */
export async function finishVerification(
  c: SecondFactorContext,
  body: Record<string, unknown>,
): Promise<Response> {
  const { sessionId, user } = c.get("current");
  await store.clearAttempts(c.env.DB, user.id);
  if (!(await store.markSessionVerified(c.env.DB, sessionId, Date.now()))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const { headers } = await getAuth(c.env, c.req.url).api.getSession({
    headers: c.req.raw.headers,
    query: { disableCookieCache: true },
    returnHeaders: true,
  });
  for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
  return c.json(body);
}
