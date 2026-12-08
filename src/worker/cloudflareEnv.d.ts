import type { Env } from "./env";

// partyserver / y-partyserver type `this.env` and their routing helpers as Cloudflare.Env.
declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      PageRoom: DurableObjectNamespace;
      IMAGES: R2Bucket;
      BETTER_AUTH_SECRET: string;
      BETTER_AUTH_URL?: string;
      ENVIRONMENT?: string;
      GOOGLE_CLIENT_ID?: string;
      GOOGLE_CLIENT_SECRET?: string;
      STAGING_GATE?: string;
      STAGING_GATE_SECRET?: string;
      ASSETS?: Fetcher;
      TEST_IDP?: Fetcher;
      ANTHROPIC_API_KEY?: string;
    }
  }
}

export type { Env };
