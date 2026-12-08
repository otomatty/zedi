import { Hono } from "hono";
import { getAuth } from "./auth";
import {
  readJsonObject,
  requireRecentSecondFactor,
  type SecondFactorEnv,
} from "./secondFactor/context";
import { currentSession } from "./secondFactor/session";
import { deleteAccount, getDeletionSummary, sameEmail } from "./services/accountDeletion";

/** 2 段階目まで終えたセッションだけ。Cookie キャッシュではなく D1 から読むので、消したアカウントの Cookie は使えない。 */
export function accountRoutes(): Hono<SecondFactorEnv> {
  const routes = new Hono<SecondFactorEnv>();

  routes.use(async (c, next) => {
    const current = await currentSession(c.env, c.req.raw, { fresh: true });
    if (!current || current.state === "expired") return c.json({ error: "unauthorized" }, 401);
    if (current.state === "pending") return c.json({ error: "second_factor_required" }, 403);
    c.set("current", current);
    await next();
  });

  routes.get("/deletion-summary", async (c) => {
    const { user } = c.get("current");
    return c.json(await getDeletionSummary(c.env.DB, user.id, user.email));
  });

  routes.delete("/", async (c) => {
    const { user } = c.get("current");
    const recent = await requireRecentSecondFactor(c);
    if (recent) return recent;
    const { email } = await readJsonObject(c);
    if (!sameEmail(email, user.email)) return c.json({ error: "email_mismatch" }, 400);
    await deleteAccount(c.env.DB, user.id, Date.now());
    // セッションは消えているので、Better Auth に Cookie(cookieCache を含む)の消し方だけ任せる。
    const { headers } = await getAuth(c.env, c.req.url).api.signOut({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
    return c.body(null, 204);
  });

  return routes;
}
