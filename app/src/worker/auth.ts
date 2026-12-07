import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import type { Env } from "./env";
import { createDefaultNote } from "./services/notes";

export const TEST_IDP_PROVIDER = "test-idp";

/** TEST_IDP バインディング経由の呼び出しに使うホスト(バインディングは無視する)。 */
const TEST_IDP_INTERNAL = "https://test-idp.internal";

/**
 * TEST_IDP バインディングがあるときだけ登録する(本番にはない)。ブラウザは `/test-idp/authorize` の
 * プロキシ経由、コード交換とユーザー情報はサービスバインディング経由で、公開ルートは要らない。
 */
function testIdpProvider(idp: Fetcher, baseURL: string) {
  return genericOAuth({
    config: [
      {
        providerId: TEST_IDP_PROVIDER,
        clientId: "zedi-app",
        authorizationUrl: `${baseURL}/test-idp/authorize`,
        scopes: ["openid", "email", "profile"],
        pkce: true,
        getToken: async ({ code, redirectURI, codeVerifier }) => {
          const res = await idp.fetch(`${TEST_IDP_INTERNAL}/test-idp/token`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "authorization_code",
              code,
              redirect_uri: redirectURI,
              client_id: "zedi-app",
              code_verifier: codeVerifier ?? "",
            }).toString(),
          });
          if (!res.ok) throw new Error(`test IdP token exchange failed: ${res.status}`);
          const token = (await res.json()) as { access_token: string; expires_in: number };
          return {
            tokenType: "Bearer",
            accessToken: token.access_token,
            accessTokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
          };
        },
        getUserInfo: async (tokens) => {
          const res = await idp.fetch(`${TEST_IDP_INTERNAL}/test-idp/userinfo`, {
            headers: { authorization: `Bearer ${tokens.accessToken ?? ""}` },
          });
          if (!res.ok) return null;
          const info = (await res.json()) as {
            sub: string;
            email: string;
            email_verified: boolean;
            name: string;
          };
          return {
            id: info.sub,
            email: info.email,
            emailVerified: info.email_verified,
            name: info.name,
          };
        },
      },
    ],
  });
}

function createAuth(env: Env, baseURL: string) {
  const db = drizzle(env.DB, { schema });
  return betterAuth({
    baseURL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    // Google is the production IdP; it is enabled only when credentials are configured.
    socialProviders: googleConfigured(env)
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID ?? "",
            clientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
          },
        }
      : {},
    session: {
      // Same as today's API: avoid a D1 read on every request by caching the session in a signed cookie.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
      // Set by the second-factor routes only (never from a request body); see secondFactor/.
      additionalFields: {
        secondFactorAt: { type: "date", required: false, input: false },
      },
    },
    plugins: env.TEST_IDP ? [testIdpProvider(env.TEST_IDP, baseURL)] : [],
    databaseHooks: {
      user: { create: { after: async (user) => createDefaultNote(env.DB, user.id) } },
    },
  });
}

/** `BETTER_AUTH_URL`、なければリクエストのオリジン(開発では任意のローカルポート)。パスキーはこのホスト名に結び付く。 */
export const appOrigin = (env: Pick<Env, "BETTER_AUTH_URL">, requestUrl: string): string =>
  env.BETTER_AUTH_URL ?? new URL(requestUrl).origin;

export const googleConfigured = (
  env: Pick<Env, "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET">,
): boolean => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export type Auth = ReturnType<typeof createAuth>;

const cache = new Map<string, Auth>();

/** オリジンとプロバイダーの組ごとに 1 つ。開発ではオリジンがリクエストに従うため、任意のローカルポートで動く。 */
export function getAuth(env: Env, requestUrl: string): Auth {
  if (!env.BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is not set");
  const baseURL = appOrigin(env, requestUrl);
  const key = `${baseURL}|${env.TEST_IDP ? "test-idp" : ""}|${googleConfigured(env) ? "google" : ""}`;
  let auth = cache.get(key);
  if (!auth) {
    auth = createAuth(env, baseURL);
    cache.set(key, auth);
  }
  return auth;
}
