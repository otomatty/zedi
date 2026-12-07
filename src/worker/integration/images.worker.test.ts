import { SELF, env, runInDurableObject } from "cloudflare:test";
import * as encoding from "lib0/encoding";
import { getServerByName } from "partyserver";
import { describe, expect, it } from "vitest";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import type { PageRoom } from "../pageRoom";
import { BASE, api, me, signIn, uniqueEmail } from "./helpers";

const MAX_BYTES = 10 * 1024 * 1024;

const SAMPLES = {
  "image/png": new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
  "image/jpeg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
  "image/gif": new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2, 3]),
  "image/webp": new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 9, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3,
  ]),
} as const;
const PNG = SAMPLES["image/png"];

async function account(label: string) {
  const cookie = await signIn(uniqueEmail(label));
  const { user, defaultNoteId } = await me(cookie);
  return { cookie, id: user.id, noteId: defaultNoteId };
}
type Account = Awaited<ReturnType<typeof account>>;

async function noteWithMember(owner: Account, member: Account | null, role: "editor" | "viewer") {
  const res = await api("/api/notes", owner.cookie, { method: "POST", body: { title: "画像" } });
  const { id } = (await res.json()) as { id: string };
  if (member) {
    const row = await env.DB.prepare("SELECT email FROM user WHERE id = ?")
      .bind(member.id)
      .first<{ email: string }>();
    const email = row?.email ?? "";
    const added = await api(`/api/notes/${id}/members`, owner.cookie, {
      method: "POST",
      body: { email, role },
    });
    expect(added.status).toBe(204);
  }
  return id;
}

function upload(noteId: string, cookie: string | null, body: BodyInit | null, type?: string) {
  const headers: Record<string, string> = { origin: BASE };
  if (cookie) headers.cookie = cookie;
  if (type) headers["content-type"] = type;
  return SELF.fetch(`${BASE}/api/notes/${noteId}/images`, { method: "POST", headers, body });
}

async function uploaded(noteId: string, cookie: string) {
  const res = await upload(noteId, cookie, PNG, "image/png");
  expect(res.status).toBe(201);
  return (await res.json()) as { id: string; src: string };
}

describe("uploading an image", () => {
  it.each(Object.entries(SAMPLES))("stores a %s and answers with its src", async (type, bytes) => {
    const owner = await account("img-up");
    const res = await upload(owner.noteId, owner.cookie, bytes, type);
    expect(res.status).toBe(201);
    const { id, src } = (await res.json()) as { id: string; src: string };
    expect(src).toBe(`/api/images/${id}`);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(
      await env.DB.prepare(
        "SELECT note_id AS noteId, uploaded_by AS by, content_type AS type, size FROM images WHERE id = ?",
      )
        .bind(id)
        .first(),
    ).toEqual({ noteId: owner.noteId, by: owner.id, type, size: bytes.length });
    const stored = await env.IMAGES.get(`images/${id}`);
    expect(new Uint8Array((await stored?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(bytes);
  });

  it("gives every upload its own id", async () => {
    const owner = await account("img-ids");
    const a = await uploaded(owner.noteId, owner.cookie);
    const b = await uploaded(owner.noteId, owner.cookie);
    expect(a.id).not.toBe(b.id);
  });

  it("refuses bytes that are not the declared image type with 415 and stores nothing", async () => {
    const owner = await account("img-fake");
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    const before = await env.IMAGES.list({ prefix: "images/" });
    expect((await upload(owner.noteId, owner.cookie, html, "image/png")).status).toBe(415);
    expect((await upload(owner.noteId, owner.cookie, PNG, "image/jpeg")).status).toBe(415);
    expect((await env.IMAGES.list({ prefix: "images/" })).objects).toHaveLength(
      before.objects.length,
    );
    expect(
      (
        await env.DB.prepare("SELECT COUNT(*) AS n FROM images WHERE note_id = ?")
          .bind(owner.noteId)
          .first<{ n: number }>()
      )?.n,
    ).toBe(0);
  });

  it("refuses SVG, even when the declared type is an allowed one", async () => {
    const owner = await account("img-svg");
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect((await upload(owner.noteId, owner.cookie, svg, "image/svg+xml")).status).toBe(415);
    expect((await upload(owner.noteId, owner.cookie, svg, "image/png")).status).toBe(415);
  });

  it("accepts exactly 10 MB and refuses one byte more with 413", async () => {
    const owner = await account("img-size");
    const withSize = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set(PNG);
      return bytes;
    };
    expect(
      (await upload(owner.noteId, owner.cookie, withSize(MAX_BYTES), "image/png")).status,
    ).toBe(201);
    expect(
      (await upload(owner.noteId, owner.cookie, withSize(MAX_BYTES + 1), "image/png")).status,
    ).toBe(413);
  });

  it("refuses an empty body with 400", async () => {
    const owner = await account("img-empty");
    expect((await upload(owner.noteId, owner.cookie, new Uint8Array(0), "image/png")).status).toBe(
      400,
    );
  });

  it("lets editors upload, turns viewers away with 403 and hides unseen notes with 404", async () => {
    const owner = await account("img-owner");
    const editor = await account("img-editor");
    const viewer = await account("img-viewer");
    const stranger = await account("img-stranger");
    const noteId = await noteWithMember(owner, editor, "editor");
    const viewerNote = await noteWithMember(owner, viewer, "viewer");

    expect((await upload(noteId, editor.cookie, PNG, "image/png")).status).toBe(201);
    expect((await upload(viewerNote, viewer.cookie, PNG, "image/png")).status).toBe(403);
    expect((await upload(noteId, stranger.cookie, PNG, "image/png")).status).toBe(404);
    expect((await upload(noteId, null, PNG, "image/png")).status).toBe(401);
  });
});

describe("reading an image", () => {
  it("serves owners and editors the bytes with locked-down headers", async () => {
    const owner = await account("img-get-owner");
    const editor = await account("img-get-editor");
    const noteId = await noteWithMember(owner, editor, "editor");
    const { src } = await uploaded(noteId, owner.cookie);
    for (const cookie of [owner.cookie, editor.cookie]) {
      const res = await api(src, cookie);
      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cache-control")).toBe("private");
      expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    }
  });

  it("answers 404 to people who cannot see the note, unknown ids and missing R2 objects", async () => {
    const owner = await account("img-404-owner");
    const stranger = await account("img-404-stranger");
    const noteId = await noteWithMember(owner, null, "viewer");
    const { id, src } = await uploaded(noteId, owner.cookie);
    expect((await api(src, stranger.cookie)).status).toBe(404);
    expect((await api(`/api/images/${crypto.randomUUID()}`, owner.cookie)).status).toBe(404);
    await env.IMAGES.delete(`images/${id}`);
    expect((await api(src, owner.cookie)).status).toBe(404);
  });

  it("lets anyone signed in read an image of a public note, but not after it goes private", async () => {
    const owner = await account("img-pub-owner");
    const stranger = await account("img-pub-stranger");
    const noteId = await noteWithMember(owner, null, "viewer");
    const { src } = await uploaded(noteId, owner.cookie);
    await api(`/api/notes/${noteId}`, owner.cookie, {
      method: "PATCH",
      body: { visibility: "public" },
    });
    expect((await api(src, stranger.cookie)).status).toBe(200);
    await api(`/api/notes/${noteId}`, owner.cookie, {
      method: "PATCH",
      body: { visibility: "private" },
    });
    expect((await api(src, stranger.cookie)).status).toBe(404);
  });

  it("requires a session", async () => {
    const owner = await account("img-anon");
    const { src } = await uploaded(owner.noteId, owner.cookie);
    expect((await api(src, null)).status).toBe(401);
  });

  it("answers 404 once the note is deleted", async () => {
    const owner = await account("img-del");
    const noteId = await noteWithMember(owner, null, "viewer");
    const { src } = await uploaded(noteId, owner.cookie);
    expect((await api(`/api/notes/${noteId}`, owner.cookie, { method: "DELETE" })).status).toBe(
      204,
    );
    expect((await api(src, owner.cookie)).status).toBe(404);
  });
});

describe("the first image becomes the page thumbnail", () => {
  it("keeps the /api/images path as pages.thumbnail_url", async () => {
    const owner = await account("img-thumb");
    const { src } = await uploaded(owner.noteId, owner.cookie);
    const created = await api(`/api/notes/${owner.noteId}/pages`, owner.cookie, {
      method: "POST",
      body: { title: "サムネイル" },
    });
    const { id } = (await created.json()) as { id: string };
    const res = await SELF.fetch(`${BASE}/parties/page-room/${id}`, {
      headers: { upgrade: "websocket", origin: BASE, cookie: owner.cookie },
    });
    expect(res.status).toBe(101);
    const socket = res.webSocket;
    if (!socket) throw new Error("Expected a WebSocket");
    socket.accept();
    const doc = new Y.Doc();
    const image = new Y.XmlElement("image");
    image.setAttribute("src", src);
    image.setAttribute("alt", "");
    doc.getXmlFragment("default").insert(0, [image]);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(doc));
    socket.send(encoding.toUint8Array(encoder));
    const stub = await getServerByName(env.PageRoom as DurableObjectNamespace<PageRoom>, id);
    await expect
      .poll(() =>
        runInDurableObject(stub, (room) => room.document.getXmlFragment("default").length),
      )
      .toBe(1);
    await runInDurableObject(stub, (room) => room.onSave());
    const row = await env.DB.prepare("SELECT thumbnail_url AS url FROM pages WHERE id = ?")
      .bind(id)
      .first<{ url: string | null }>();
    expect(row?.url).toBe(src);
    const listed = await api(`/api/notes/${owner.noteId}/pages`, owner.cookie);
    const { items } = (await listed.json()) as {
      items: { id: string; thumbnailUrl: string | null }[];
    };
    expect(items.find((item) => item.id === id)?.thumbnailUrl).toBe(src);
    socket.close(1000);
    doc.destroy();
  });
});
