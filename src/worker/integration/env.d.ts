import type { D1Migration } from "cloudflare:test";
import type { Env as WorkerEnv } from "../env";

declare global {
  namespace Cloudflare {
    interface Env extends WorkerEnv {
      /** vitest.config.worker.ts だけが設定する。 */
      TEST_MIGRATIONS?: D1Migration[];
    }
  }
}
