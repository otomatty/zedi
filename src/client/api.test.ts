import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  fetchMe,
  fetchNotes,
  fetchNote,
  fetchMembers,
  fetchTags,
  fetchPinnedPages,
  fetchConnections,
  fetchPageList,
  setNoteVisibility,
  inviteMember,
  updateMember,
  removeMember,
  setPagePinned,
  createNote,
  updateNote,
  deleteNote,
} from "./api";

const me = {
  user: { id: "u1", email: "a@test.zedi-note.app", name: "a" },
  defaultNoteId: "n1",
};

function respond(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchMe", () => {
  it("returns the user when signed in", async () => {
    respond(200, me);
    expect(await fetchMe()).toEqual(me);
  });

  it("returns null when there is no session", async () => {
    respond(401, { error: "unauthorized" });
    expect(await fetchMe()).toBeNull();
  });

  it("says when the session still needs the second factor", async () => {
    respond(403, { error: "second_factor_required" });
    expect(await fetchMe()).toBe("secondFactor");
  });

  it("treats any other refusal as an error", async () => {
    respond(403, { error: "forbidden" });
    await expect(fetchMe()).rejects.toBeInstanceOf(ApiError);
    respond(500, {});
    await expect(fetchMe()).rejects.toBeInstanceOf(ApiError);
  });
});

describe("note and page APIs", () => {
  it.each([
    [() => fetchNotes(), "/api/notes"],
    [() => fetchNote("a/b"), "/api/notes/a%2Fb"],
    [() => fetchMembers("n"), "/api/notes/n/members"],
    [() => fetchTags("n"), "/api/notes/n/tags"],
    [() => fetchPinnedPages("n"), "/api/notes/n/pinned"],
    [() => fetchConnections("p"), "/api/pages/p/connections"],
    [
      () => fetchPageList("n", "a&b", "資料"),
      "/api/notes/n/pages?limit=100&cursor=a%26b&tag=%E8%B3%87%E6%96%99",
    ],
  ] as const)("reads the response from %s", async (call, url) => {
    respond(200, { items: [] });
    expect(await call()).toEqual({ items: [] });
    expect(fetch).toHaveBeenCalledWith(url, undefined);
  });

  it.each([
    [() => setNoteVisibility("n", "unlisted"), "/api/notes/n", "PATCH", { visibility: "unlisted" }],
    [
      () => inviteMember("n", "a@example.com", "editor"),
      "/api/notes/n/members",
      "POST",
      { email: "a@example.com", role: "editor" },
    ],
    [
      () => updateMember("n", "u/a", "viewer"),
      "/api/notes/n/members/u%2Fa",
      "PATCH",
      { role: "viewer" },
    ],
    [() => removeMember("n", "u"), "/api/notes/n/members/u", "DELETE", undefined],
    [() => setPagePinned("p", false), "/api/pages/p", "PATCH", { pinned: false }],
  ] as const)("accepts an empty successful response from %s", async (call, url, method, body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await expect(call()).resolves.toBeUndefined();
    const fetchCall = vi.mocked(fetch).mock.calls[0];
    if (!fetchCall) throw new Error("Expected the API write to call fetch");
    const [actualUrl, init] = fetchCall;
    expect(actualUrl).toBe(url);
    expect(init?.method).toBe(method);
    expect(init?.body).toBe(body && JSON.stringify(body));
    if (body) expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("creates a note with its title and color and returns the new id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ id: "n9" }), { status: 201 })),
    );
    expect(await createNote("研究", 3)).toEqual({ id: "n9" });
    const [url, init] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe("/api/notes");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ title: "研究", color: 3 });
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("keeps the HTTP status when creating a note fails", async () => {
    respond(400, { error: "invalid note" });
    await expect(createNote("", null)).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    [
      () => updateNote("a/b", { title: "t", color: null }),
      "/api/notes/a%2Fb",
      "PATCH",
      { title: "t", color: null },
    ],
    [() => deleteNote("a/b"), "/api/notes/a%2Fb", "DELETE", undefined],
  ] as const)("writes with %s", async (call, url, method, body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await expect(call()).resolves.toBeUndefined();
    const [actualUrl, init] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(actualUrl).toBe(url);
    expect(init?.method).toBe(method);
    expect(init?.body).toBe(body && JSON.stringify(body));
  });

  it("keeps the invitation's HTTP error status", async () => {
    respond(404, { error: "user not found" });
    await expect(inviteMember("n", "a@example.com", "viewer")).rejects.toMatchObject({
      status: 404,
    });
  });
});
