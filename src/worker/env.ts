export interface Env {
  DB: D1Database;
  PageRoom: DurableObjectNamespace;
  IMAGES: R2Bucket;
  /** `wrangler secret put` / `.dev.vars` で設定する。 */
  BETTER_AUTH_SECRET: string;
  /** 開発ではリクエストのオリジンが既定。 */
  BETTER_AUTH_URL?: string;
  /** `development` のときだけシード用ルートが有効。 */
  ENVIRONMENT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** `"required"` のときだけ門番が働く。`wrangler.jsonc` の `env.staging` でだけ設定する。 */
  STAGING_GATE?: string;
  /** 32 文字以上の合言葉。`wrangler secret put` で登録する。未登録や文字数不足の場合、ステージングは 503 を返す。 */
  STAGING_GATE_SECRET?: string;
  /** 門番を通過した後で静的ファイルを配信する。ステージングでだけ結び付ける。 */
  /** Google の代わりをするテスト用 IdP の Worker(`wrangler.test-idp.jsonc`)。本番には結び付けない。 */
  TEST_IDP?: Fetcher;
  /** `wrangler secret put` / `.dev.vars` で設定する。未設定なら AI の API は 503 を返す。 */
  ANTHROPIC_API_KEY?: string;
}

export const isDevelopment = (env: Pick<Env, "ENVIRONMENT">): boolean =>
  env.ENVIRONMENT === "development";
