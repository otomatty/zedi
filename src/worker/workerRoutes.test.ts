import { describe, expect, it } from "vitest";
import { isWorkerRoute } from "./workerRoutes";

// Match only the exact root and the configured wildcard prefixes.
// ルートの完全一致と、設定されたワイルドカードの接頭辞を確認する。
describe("isWorkerRoute", () => {
  it.each(["/", "/api/", "/api/me", "/parties/page-room/x", "/test-idp/login"])(
    "routes %s to the Worker",
    (pathname) => expect(isWorkerRoute(pathname)).toBe(true),
  );

  it.each(["/notes", "/n", "/n/abc", "/assets/x.js", "/api", "/apix", "/parties", "/test-idp"])(
    "leaves %s to static assets",
    (pathname) => expect(isWorkerRoute(pathname)).toBe(false),
  );
});
