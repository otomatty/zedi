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
  uploadImage,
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

  it("says when the staging gate has not been passed", async () => {
    respond(401, { error: "staging_gate" });
    expect(await fetchMe()).toBe("stagingGate");
  });

  it("treats a 401 with any other body as no session", async () => {
    respond(401, { error: "other" });
    expect(await fetchMe()).toBeNull();
  });

  it("treats a 401 with a non-JSON body as no session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { status: 401 })),
    );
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

describe("uploadImage", () => {
  class FakeXhr {
    static last: FakeXhr;
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: unknown;
    status = 0;
    responseText = "";
    aborted = false;
    upload: { onprogress: ((e: unknown) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
    }
    send(body: unknown) {
      this.body = body;
    }
    abort() {
      this.aborted = true;
      this.onabort?.();
    }
    finish(status: number, body: unknown) {
      this.status = status;
      this.responseText = JSON.stringify(body);
      this.onload?.();
    }
  }
  const file = new File([new Uint8Array(3)], "a.png", { type: "image/png" });
  const hooks = () => ({ signal: new AbortController().signal, onProgress: vi.fn() });

  it("posts the raw file with its type and answers with the src", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const promise = uploadImage("n 1", file, hooks());
    expect(FakeXhr.last.method).toBe("POST");
    expect(FakeXhr.last.url).toBe("/api/notes/n%201/images");
    expect(FakeXhr.last.headers["content-type"]).toBe("image/png");
    expect(FakeXhr.last.body).toBe(file);
    FakeXhr.last.finish(201, { id: "i1", src: "/api/images/i1" });
    expect(await promise).toEqual({ src: "/api/images/i1" });
  });

  it("reports the progress as a ratio, or null when the size is unknown", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const h = hooks();
    const promise = uploadImage("n1", file, h);
    FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    FakeXhr.last.upload.onprogress?.({ lengthComputable: false, loaded: 1, total: 0 });
    expect(h.onProgress.mock.calls).toEqual([[0.25], [null]]);
    FakeXhr.last.finish(201, { src: "/api/images/i1" });
    await promise;
  });

  it("rejects with the status when the server refuses", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const promise = uploadImage("n1", file, hooks());
    FakeXhr.last.finish(413, { error: "image too large" });
    await expect(promise).rejects.toMatchObject({ status: 413 });
  });

  it("rejects when the answer has no src", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const promise = uploadImage("n1", file, hooks());
    FakeXhr.last.finish(201, {});
    await expect(promise).rejects.toBeInstanceOf(Error);
  });

  it("rejects on a network failure", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const promise = uploadImage("n1", file, hooks());
    FakeXhr.last.onerror?.();
    await expect(promise).rejects.toBeInstanceOf(Error);
  });

  it("aborts the request when the signal fires, and never sends if already aborted", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const controller = new AbortController();
    const promise = uploadImage("n1", file, { signal: controller.signal, onProgress: vi.fn() });
    controller.abort();
    expect(FakeXhr.last.aborted).toBe(true);
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });

    const done = new AbortController();
    done.abort();
    await expect(
      uploadImage("n1", file, { signal: done.signal, onProgress: vi.fn() }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
