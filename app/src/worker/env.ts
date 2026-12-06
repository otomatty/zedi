/**
 * Worker bindings and variables.
 * Worker のバインディングと変数。
 */
export interface Env {
  DB: D1Database;
  PageRoom: DurableObjectNamespace;
  /** Better Auth signing secret (`wrangler secret put` / `.dev.vars`). */
  BETTER_AUTH_SECRET: string;
  /** Public origin; defaults to the request origin in development. */
  BETTER_AUTH_URL?: string;
  /** `development` enables the seeding route. */
  ENVIRONMENT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /**
   * The gate runs only when set to `"required"`. Set it only in `env.staging` in `wrangler.jsonc`.
   * `"required"` のときだけ門番が働く。`wrangler.jsonc` の `env.staging` でだけ設定する。
   */
  STAGING_GATE?: string;
  /**
   * Passphrase of at least 32 characters. Register it with `wrangler secret put`.
   * Staging returns 503 if the passphrase is missing or too short.
   * 32 文字以上の合言葉。`wrangler secret put` で登録する。未登録や文字数不足の場合、ステージングは 503 を返す。
   */
  STAGING_GATE_SECRET?: string;
  /**
   * Static assets binding for serving files after the gate. Bound only in staging.
   * 門番を通過した後で静的ファイルを配信するためのバインディング。ステージングでだけ結び付ける。
   */
  ASSETS?: Fetcher;
  /**
   * Test IdP Worker (`wrangler.test-idp.jsonc`) that stands in for Google. Bound in local runs,
   * tests, Previews and staging; never in production.
   */
  TEST_IDP?: Fetcher;
}

/** Whether development-only routes (seeding) are enabled. */
export const isDevelopment = (env: Pick<Env, "ENVIRONMENT">): boolean =>
  env.ENVIRONMENT === "development";
