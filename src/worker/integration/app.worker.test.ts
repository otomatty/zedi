import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { BASE, api, signIn, uniqueEmail } from "./helpers";

describe("worker app", () => {
  it("redirects the root to the notes list with a 302", async () => {
    const res = await SELF.fetch(`${BASE}/`, { redirect: "manual" });
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("location") ?? "", BASE);
    expect(location.pathname).toBe("/notes");
    expect(location.search).toBe("");
  });

  it("requires a session for the mock AI stream and streams SSE when signed in", async () => {
    expect((await api("/api/ai/chat?tokens=3&interval=0", null)).status).toBe(401);
    const res = await api("/api/ai/chat?tokens=3&interval=0", await signIn(uniqueEmail("ai")));
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const body = await res.text();
    expect(body.match(/^data: \{"t":/gm)).toHaveLength(3);
    expect(body).toContain("event: done");
  });
});
