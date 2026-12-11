import { describe, expect, it, vi } from "vitest";
import { withStagingGate } from "./gate";

const secret = "a".repeat(32);
const now = 1_800_000_000;
const cookieName = "__Host-zedi-staging-gate";

function login(passphrase: string): Request {
  return new Request("https://staging.example/__staging-gate", {
    method: "POST",
    body: new URLSearchParams({ passphrase }),
  });
}

function setup(config: { STAGING_GATE?: string; STAGING_GATE_SECRET?: string } = {}) {
  const appResponse = new Response("app");
  const next = vi.fn(() => appResponse);
  const fetch = vi.fn(async (_request: Request) => new Response("asset"));
  const env = {
    STAGING_GATE: "required",
    STAGING_GATE_SECRET: secret,
    ...config,
    ASSETS: { fetch },
  };
  const run = (request: Request, time = now) => withStagingGate(request, env, next, time);
  return { appResponse, next, fetch, run };
}

function expectGateHeaders(response: Response): void {
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-robots-tag")).toBe("noindex");
}

// Exercise the gate as the Worker entry point sees it.
// Worker の入口と同じ形で門番の振る舞いを確認する。
describe("withStagingGate", () => {
  it.each([undefined, "on", "REQUIRED"])("passes through when the flag is %s", async (flag) => {
    const { run, next, fetch, appResponse } = setup({ STAGING_GATE: flag });
    const request = login(secret);
    const headers = vi.spyOn(request, "headers", "get");
    expect(await run(request)).toBe(appResponse);
    expect(headers).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
    expect(next).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([undefined, "a".repeat(31)])("closes when the secret is invalid", async (configured) => {
    const { run, next, fetch } = setup({ STAGING_GATE_SECRET: configured });
    const response = await run(
      new Request("https://staging.example/notes", {
        headers: { "x-staging-gate": configured ?? secret },
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("staging gate is not configured");
    expectGateHeaders(response);
    expect(next).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("serves the SPA shell without a pass and marks it noindex", async () => {
    const { run, next, fetch } = setup();
    const request = new Request("https://staging.example/notes", {
      headers: { accept: "text/html" },
    });
    const response = await run(request);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("asset");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(fetch).toHaveBeenCalledWith(request);
    expect(next).not.toHaveBeenCalled();
  });

  it("serves static assets without a pass", async () => {
    const { run, next, fetch } = setup();
    const response = await run(new Request("https://staging.example/assets/x.js"));
    expect(await response.text()).toBe("asset");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(fetch).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it("serves the SPA shell on GET /__staging-gate without a pass", async () => {
    const { run, next, fetch } = setup();
    const response = await run(new Request("https://staging.example/__staging-gate"));
    expect(await response.text()).toBe("asset");
    expect(fetch).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it("hands / to the app without a pass", async () => {
    const { run, next, fetch, appResponse } = setup();
    expect(await run(new Request("https://staging.example/"))).toBe(appResponse);
    expect(fetch).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it("uses the app for a request without a pass when no asset binding exists", async () => {
    const env = { STAGING_GATE: "required", STAGING_GATE_SECRET: secret };
    const response = new Response("app");
    expect(
      await withStagingGate(new Request("https://staging.example/notes"), env, () => response, now),
    ).toBe(response);
  });

  it.each([
    ["/api/me", {}],
    ["/parties/page-room/x", { upgrade: "websocket" }],
    ["/test-idp/authorize", {}],
    ["/api/me", { accept: "text/html" }],
    ["/test-idp/authorize", { accept: "text/html" }],
  ] as const)("blocks an unauthenticated request to %s", async (path, headers) => {
    const { run, next, fetch } = setup();
    const response = await run(new Request("https://staging.example" + path, { headers }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "staging_gate" });
    expectGateHeaders(response);
    expect(next).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["GET", "POST", "HEAD"])("answers 401 JSON to %s /api/me", async (method) => {
    const { run } = setup();
    const response = await run(
      new Request("https://staging.example/api/me", { method, headers: { accept: "text/html" } }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/json");
  });
});

// Verify pass issuance.
// 通行証の発行を確認する。
describe("staging gate sign-in", () => {
  it("does not accept a passphrase submitted to an API route", async () => {
    const { run, next } = setup();
    const response = await run(
      new Request("https://staging.example/api/pages", {
        method: "POST",
        body: new URLSearchParams({ passphrase: secret }),
      }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "staging_gate" });
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(next).not.toHaveBeenCalled();
  });

  it("issues a secure cookie with 204 after successful login", async () => {
    const { run, next, fetch } = setup();
    const response = await run(login(secret));
    expect(response.status).toBe(204);
    const [cookie, ...attributes] = response.headers.get("set-cookie")?.split("; ") ?? [];
    expect(cookie).toMatch(/^__Host-zedi-staging-gate=1802592000\.[A-Za-z0-9_-]{43}$/);
    expect(attributes.sort()).toEqual([
      "HttpOnly",
      "Max-Age=2592000",
      "Path=/",
      "SameSite=Lax",
      "Secure",
    ]);
    expectGateHeaders(response);
    expect(response.headers.has("location")).toBe(false);
    expect(await response.text()).toBe("");
    expect(next).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lets the issued cookie reach the app", async () => {
    const { run, next, appResponse } = setup();
    const cookie = (await run(login(secret))).headers.get("set-cookie")?.split(";")[0] ?? "";
    const response = await run(
      new Request("https://staging.example/api/me", { headers: { cookie } }),
    );
    expect(response).toBe(appResponse);
    expect(next).toHaveBeenCalledOnce();
  });

  it.each([
    login("wrong"),
    login(""),
    new Request("https://staging.example/__staging-gate", { method: "POST" }),
    new Request("https://staging.example/__staging-gate", { method: "POST", body: "{}" }),
  ])("rejects incorrect, empty, missing, and invalid form submissions", async (request) => {
    const { run, next, fetch } = setup();
    const response = await run(request);
    expect(response.status).toBe(401);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "staging_gate" });
    expectGateHeaders(response);
    expect(next).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

// Verify accepted credentials and routing after authentication.
// 認証情報の有効性と認証後の振り分けを確認する。
describe("staging gate credentials", () => {
  it("uses system time in seconds when now is omitted and expires the pass after 30 days", async () => {
    const env = { STAGING_GATE: "required", STAGING_GATE_SECRET: secret };
    const appResponse = new Response("app");
    const next = vi.fn(() => appResponse);

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(now * 1000);
      const issued = await withStagingGate(login(secret), env, next);
      expect(issued.status).toBe(204);
      const cookie = issued.headers.get("set-cookie")?.split(";")[0] ?? "";
      expect(cookie).toMatch(/^__Host-zedi-staging-gate=1802592000\./);
      const request = new Request("https://staging.example/api/me", { headers: { cookie } });
      expect(await withStagingGate(request, env, next)).toBe(appResponse);

      vi.setSystemTime((now + 30 * 24 * 60 * 60) * 1000);
      expect((await withStagingGate(request, env, next)).status).toBe(401);
      expect(next).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("routes authenticated requests to the app or the asset binding", async () => {
    const { run, next, fetch, appResponse } = setup();
    const response = await run(login(secret));
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    expect(cookie).toBeDefined();
    const headers = { cookie: "other=irrelevant; " + cookie };
    expect(await run(new Request("https://staging.example/api/me", { headers }))).toBe(appResponse);
    expect(
      await run(
        new Request("https://staging.example/parties/page-room/x", {
          headers: { ...headers, upgrade: "websocket" },
        }),
      ),
    ).toBe(appResponse);
    expect(next).toHaveBeenCalledTimes(2);
    expect(fetch).not.toHaveBeenCalled();
    for (const path of ["/notes", "/assets/x.js"]) {
      const request = new Request("https://staging.example" + path, { headers });
      const asset = await run(request);
      expect(await asset.text()).toBe("asset");
      expect(asset.headers.get("x-robots-tag")).toBe("noindex");
      expect(fetch).toHaveBeenLastCalledWith(request);
    }
    expect(next).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps status and headers of an asset response and tolerates immutable headers", async () => {
    const immutable = Response.redirect("https://staging.example/notes", 302);
    expect(() => immutable.headers.set("x", "y")).toThrow();
    const env = {
      STAGING_GATE: "required",
      STAGING_GATE_SECRET: secret,
      ASSETS: { fetch: async () => immutable },
    };
    const response = await withStagingGate(
      new Request("https://staging.example/notes"),
      env,
      () => new Response("app"),
      now,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://staging.example/notes");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("uses the app for an authenticated request when no asset binding exists", async () => {
    const request = new Request("https://staging.example/notes", {
      headers: { "x-staging-gate": secret },
    });
    const env = { STAGING_GATE: "required", STAGING_GATE_SECRET: secret };
    const response = new Response("app");
    expect(await withStagingGate(request, env, () => response, now)).toBe(response);
  });

  it("accepts only the matching machine header and allows it independently of the cookie", async () => {
    const { run, next, appResponse } = setup();
    for (const passphrase of [secret.slice(1) + "b", "short"]) {
      const response = await run(
        new Request("https://staging.example/api/me", {
          headers: { "x-staging-gate": passphrase },
        }),
      );
      expect(response.status).toBe(401);
    }
    expect(next).not.toHaveBeenCalled();
    expect(
      await run(
        new Request("https://staging.example/api/me", {
          headers: { "x-staging-gate": secret, cookie: cookieName + "=malformed" },
        }),
      ),
    ).toBe(appResponse);
    expect(next).toHaveBeenCalledOnce();
  });

  it("rejects expired, altered, foreign, and malformed cookies", async () => {
    const { run, next, appResponse } = setup();
    const issued = (await run(login(secret))).headers.get("set-cookie")?.split(";")[0] ?? "";
    const expiry = now + 2_592_000;
    const foreignSecret = "b".repeat(32);
    const foreign = await setup({ STAGING_GATE_SECRET: foreignSecret }).run(login(foreignSecret));
    const foreignCookie = foreign.headers.get("set-cookie")?.split(";")[0] ?? "";
    const badSignature = issued.replace(/\.(.)/, (_, first: string) =>
      first === "A" ? ".B" : ".A",
    );
    for (const [cookie, time] of [
      [issued, expiry + 1],
      [issued, expiry],
      [badSignature, now],
      [foreignCookie, now],
      [issued.replace(String(expiry), String(expiry + 1)), now],
      [issued + "!", now],
      ["wrong-" + issued, now],
      [cookieName + "=invalid", now],
    ] as const) {
      const response = await run(
        new Request("https://staging.example/api/me", { headers: { cookie } }),
        time,
      );
      expect(response.status).toBe(401);
    }
    expect(next).not.toHaveBeenCalled();
    expect(
      await run(
        new Request("https://staging.example/api/me", { headers: { cookie: issued } }),
        expiry - 1,
      ),
    ).toBe(appResponse);
    expect(next).toHaveBeenCalledOnce();
  });
});
