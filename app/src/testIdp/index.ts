import { createTestIdp } from "./app";

/** アプリからはサービスバインディングと、プロキシする `/test-idp/authorize` でだけ呼ばれる。 */
interface TestIdpEnv {
  TEST_IDP_SECRET: string;
  TEST_IDP_PASSWORD: string;
  /** 既定は `test.zedi-note.app`。 */
  TEST_IDP_EMAIL_DOMAIN?: string;
}

export default {
  fetch(request: Request, env: TestIdpEnv): Response | Promise<Response> {
    if (!env.TEST_IDP_SECRET || !env.TEST_IDP_PASSWORD) {
      return new Response("TEST_IDP_SECRET and TEST_IDP_PASSWORD must be set", { status: 500 });
    }
    return createTestIdp({
      secret: env.TEST_IDP_SECRET,
      password: env.TEST_IDP_PASSWORD,
      emailDomain: env.TEST_IDP_EMAIL_DOMAIN ?? "test.zedi-note.app",
      clientId: "zedi-app",
    }).fetch(request);
  },
} satisfies ExportedHandler<TestIdpEnv>;
