import { getAuth } from "../auth";
import type { Env } from "../env";
import { secondFactorState, type SecondFactorState } from "./state";
import { deleteSession } from "./store";

export interface CurrentSession {
  sessionId: string;
  user: { id: string; email: string; name: string };
  state: SecondFactorState;
}

/** 期限切れの未確認セッションは消して `expired` を返す。`fresh` は 5 分の Cookie キャッシュではなく D1 から読むので、終えたセッションは見つからない。 */
export async function currentSession(
  env: Env,
  request: Request,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<CurrentSession | null> {
  const found = await getAuth(env, request.url).api.getSession({
    headers: request.headers,
    query: { disableCookieCache: fresh },
  });
  if (!found) return null;
  const state = secondFactorState(found.session, Date.now());
  if (state === "expired") await deleteSession(env.DB, found.session.id);
  const { id, email, name } = found.user;
  return { sessionId: found.session.id, user: { id, email, name }, state };
}
