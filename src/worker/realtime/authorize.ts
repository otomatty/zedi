import type { Env } from "../env";
import { currentSession } from "../secondFactor/session";
import { getPageAccess } from "../services/access";

/** Worker が付ける。クライアントからの値は信用しない。 */
export const ROLE_HEADER = "x-zedi-role";

/** Worker が付ける。クライアントからの値は信用しない。 */
export const USER_HEADER = "x-zedi-user";

/** Worker が付ける。クライアントからの値は信用しない。 */
export const SESSION_HEADER = "x-zedi-session";

/** 未ログインは 401、2 段階目の前は 403、権限なしは 404(存在を明かさない)。 */
export async function authorizeRealtime(
  request: Request,
  env: Env,
  pageId: string,
): Promise<Request | Response> {
  const current = await currentSession(env, request, { fresh: true });
  if (!current || current.state === "expired") return new Response("Unauthorized", { status: 401 });
  if (current.state === "pending") return new Response("Second factor required", { status: 403 });
  const page = await getPageAccess(env.DB, current.user.id, pageId);
  if (!page) return new Response("Not found", { status: 404 });
  const forwarded = new Request(request);
  forwarded.headers.set(ROLE_HEADER, page.role);
  forwarded.headers.set(USER_HEADER, current.user.id);
  forwarded.headers.set(SESSION_HEADER, current.sessionId);
  return forwarded;
}
