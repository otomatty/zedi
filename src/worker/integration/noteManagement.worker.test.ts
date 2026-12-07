import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { BASE, api, me, signIn, uniqueEmail } from "./helpers";
import { SELF } from "cloudflare:test";

async function account(label: string) {
  const email = uniqueEmail(label);
  const cookie = await signIn(email);
  const { user, defaultNoteId } = await me(cookie);
  return { email, cookie, id: user.id, defaultNoteId };
}

type Owner = Awaited<ReturnType<typeof account>>;

async function createNote(owner: Owner, body: unknown): Promise<string> {
  const res = await api("/api/notes", owner.cookie, { method: "POST", body });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return id;
}

async function addMember(noteId: string, owner: Owner, email: string, role: "editor" | "viewer") {
  const res = await api(`/api/notes/${noteId}/members`, owner.cookie, {
    method: "POST",
    body: { email, role },
  });
  expect(res.status).toBe(204);
}

async function addPage(owner: Owner, noteId: string, title: string): Promise<string> {
  const res = await api(`/api/notes/${noteId}/pages`, owner.cookie, {
    method: "POST",
    body: { title },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function count(sql: string, ...binds: unknown[]): Promise<number> {
  const row = await env.DB.prepare(sql)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? -1;
}

type Listed = { id: string; title: string; color: number | null; role: string; isDefault: boolean };
async function listed(cookie: string): Promise<Listed[]> {
  const res = await api("/api/notes", cookie);
  return ((await res.json()) as { items: Listed[] }).items;
}

describe("creating a note", () => {
  it("makes the creator the owner of a private, non-default note and lists it with its color", async () => {
    const owner = await account("create-owner");
    const id = await createNote(owner, { title: "  研究ノート  ", color: 3 });
    const row = await env.DB.prepare(
      "SELECT owner_id AS ownerId, title, color, visibility, is_default AS isDefault FROM notes WHERE id = ?",
    )
      .bind(id)
      .first();
    expect(row).toEqual({
      ownerId: owner.id,
      title: "研究ノート",
      color: 3,
      visibility: "private",
      isDefault: 0,
    });
    const found = (await listed(owner.cookie)).find((note) => note.id === id);
    expect(found).toMatchObject({ title: "研究ノート", color: 3, role: "owner", isDefault: false });
    const detail = await api(`/api/notes/${id}`, owner.cookie);
    expect(await detail.json()).toMatchObject({ id, color: 3 });
  });

  it.each([[undefined], [null]])("stores no color when it is %s", async (color) => {
    const owner = await account("create-nocolor");
    const id = await createNote(
      owner,
      color === undefined ? { title: "A" } : { title: "A", color },
    );
    expect((await listed(owner.cookie)).find((note) => note.id === id)?.color).toBeNull();
  });

  it("accepts an 80 character title and rejects invalid input with 400", async () => {
    const owner = await account("create-invalid");
    await createNote(owner, { title: "あ".repeat(80) });
    const bad: unknown[] = [
      {},
      { title: "" },
      { title: "   " },
      { title: "あ".repeat(81) },
      { title: 5 },
      { title: "x", color: 0 },
      { title: "x", color: 5 },
      { title: "x", color: 1.5 },
      { title: "x", color: "2" },
      [],
    ];
    for (const body of bad) {
      const res = await api("/api/notes", owner.cookie, { method: "POST", body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await api("/api/notes", null, { method: "POST", body: { title: "x" } })).status).toBe(
      401,
    );
  });
});

describe("renaming and recoloring a note", () => {
  it("changes only the fields that are sent", async () => {
    const owner = await account("patch-owner");
    const id = await createNote(owner, { title: "元の名前", color: 1 });
    const patch = (body: unknown) =>
      api(`/api/notes/${id}`, owner.cookie, { method: "PATCH", body });
    expect((await patch({ title: " 新しい名前 " })).status).toBe(204);
    expect((await listed(owner.cookie)).find((n) => n.id === id)).toMatchObject({
      title: "新しい名前",
      color: 1,
    });
    expect((await patch({ color: 4 })).status).toBe(204);
    expect((await listed(owner.cookie)).find((n) => n.id === id)).toMatchObject({
      title: "新しい名前",
      color: 4,
    });
    expect((await patch({ color: null })).status).toBe(204);
    expect((await listed(owner.cookie)).find((n) => n.id === id)?.color).toBeNull();
    expect((await patch({ title: "t", color: 2, visibility: "public" })).status).toBe(204);
    expect(await (await api(`/api/notes/${id}`, owner.cookie)).json()).toEqual({
      id,
      title: "t",
      color: 2,
      visibility: "public",
      role: "owner",
    });
  });

  it("rejects empty and invalid bodies, and non-owners", async () => {
    const owner = await account("patch-guard-owner");
    const editor = await account("patch-guard-editor");
    const outsider = await account("patch-guard-outsider");
    const id = await createNote(owner, { title: "守る" });
    await addMember(id, owner, editor.email, "editor");
    const patch = (cookie: string, body: unknown) =>
      api(`/api/notes/${id}`, cookie, { method: "PATCH", body });
    for (const body of [
      {},
      { title: "" },
      { title: "あ".repeat(81) },
      { color: 9 },
      { visibility: "x" },
    ]) {
      expect((await patch(owner.cookie, body)).status, JSON.stringify(body)).toBe(400);
    }
    // 検査に失敗した body は何も変えない。
    expect((await patch(owner.cookie, { title: "ok", color: 9 })).status).toBe(400);
    expect((await listed(owner.cookie)).find((n) => n.id === id)?.title).toBe("守る");
    expect((await patch(editor.cookie, { title: "x" })).status).toBe(403);
    expect((await patch(outsider.cookie, { title: "x" })).status).toBe(404);
  });
});

describe("deleting a note", () => {
  it("removes the note with its pages, members, links and tags, leaving other notes intact", async () => {
    const owner = await account("delete-owner");
    const member = await account("delete-member");
    const doomed = await createNote(owner, { title: "消す" });
    await addMember(doomed, owner, member.email, "viewer");
    const first = await addPage(owner, doomed, "ページ 1");
    await addPage(owner, doomed, "ページ 2");
    await env.DB.prepare(
      "INSERT INTO page_tags (page_id, note_id, tag_key, tag) VALUES (?, ?, 'a', 'a')",
    )
      .bind(first, doomed)
      .run();
    await env.DB.prepare(
      "INSERT INTO page_links (source_page_id, note_id, target_key, target_title) VALUES (?, ?, 'b', 'b')",
    )
      .bind(first, doomed)
      .run();
    await addPage(owner, owner.defaultNoteId, "残るページ");
    const countBefore = await count(
      "SELECT page_count AS n FROM notes WHERE id = ?",
      owner.defaultNoteId,
    );

    const res = await api(`/api/notes/${doomed}`, owner.cookie, { method: "DELETE" });
    expect(res.status).toBe(204);

    for (const table of ["pages", "note_members", "page_tags", "page_links"]) {
      expect(
        await count(`SELECT COUNT(*) AS n FROM ${table} WHERE note_id = ?`, doomed),
        table,
      ).toBe(0);
    }
    expect(await count("SELECT COUNT(*) AS n FROM notes WHERE id = ?", doomed)).toBe(0);
    expect(await count("SELECT page_count AS n FROM notes WHERE id = ?", owner.defaultNoteId)).toBe(
      countBefore,
    );
    expect((await api(`/api/notes/${doomed}`, owner.cookie)).status).toBe(404);
    expect((await api(`/api/notes/${doomed}`, member.cookie)).status).toBe(404);
    expect((await api(`/api/pages/${first}`, owner.cookie)).status).toBe(404);
    const socket = await SELF.fetch(`${BASE}/parties/page-room/${first}`, {
      headers: { upgrade: "websocket", origin: BASE, cookie: owner.cookie },
    });
    expect(socket.status).toBe(404);
  });

  it("records every deleted page id and never lets it be created again, in any note", async () => {
    const owner = await account("reuse-owner");
    const other = await account("reuse-other");
    const doomed = await createNote(owner, { title: "消す" });
    const kept = await addPage(owner, owner.defaultNoteId, "残る");
    const ids = [
      await addPage(owner, doomed, "ページ 1"),
      await addPage(owner, doomed, "ページ 2"),
    ];
    const create = (who: Owner, noteId: string, id: string) =>
      api(`/api/notes/${noteId}/pages`, who.cookie, {
        method: "POST",
        body: { id, title: "復活" },
      });
    const recorded = (id: string) =>
      count("SELECT COUNT(*) AS n FROM deleted_page_ids WHERE id = ?", id);

    expect((await api(`/api/notes/${doomed}`, owner.cookie, { method: "DELETE" })).status).toBe(
      204,
    );

    for (const id of ids) {
      expect(await recorded(id)).toBe(1);
      expect((await create(other, other.defaultNoteId, id)).status).toBe(409);
      expect((await create(owner, owner.defaultNoteId, id)).status).toBe(409);
      expect(await count("SELECT COUNT(*) AS n FROM pages WHERE id = ?", id)).toBe(0);
    }
    expect(await recorded(kept)).toBe(0);
    const retry = await create(owner, owner.defaultNoteId, kept);
    expect(retry.status).toBe(200);
  });

  it("is for the owner only, and never for the default note", async () => {
    const owner = await account("delete-guard-owner");
    const editor = await account("delete-guard-editor");
    const outsider = await account("delete-guard-outsider");
    const id = await createNote(owner, { title: "守る" });
    await addMember(id, owner, editor.email, "editor");
    const remove = (cookie: string, noteId: string) =>
      api(`/api/notes/${noteId}`, cookie, { method: "DELETE" });
    expect((await remove(editor.cookie, id)).status).toBe(403);
    expect((await remove(outsider.cookie, id)).status).toBe(404);
    expect((await remove(owner.cookie, owner.defaultNoteId)).status).toBe(409);
    expect((await listed(owner.cookie)).some((n) => n.id === owner.defaultNoteId)).toBe(true);
    expect((await api(`/api/notes/${id}`, null, { method: "DELETE" })).status).toBe(401);
    expect((await remove(owner.cookie, id)).status).toBe(204);
    expect((await remove(owner.cookie, id)).status).toBe(404);
  });
});

describe("leaving a note", () => {
  it("lets a member remove themselves, but not the owner or someone else", async () => {
    const owner = await account("leave-owner");
    const editor = await account("leave-editor");
    const viewer = await account("leave-viewer");
    const id = await createNote(owner, { title: "共有" });
    await addMember(id, owner, editor.email, "editor");
    await addMember(id, owner, viewer.email, "viewer");
    const members = `/api/notes/${id}/members`;
    expect((await api(`${members}/${viewer.id}`, editor.cookie, { method: "DELETE" })).status).toBe(
      403,
    );
    expect((await api(`${members}/${owner.id}`, owner.cookie, { method: "DELETE" })).status).toBe(
      400,
    );
    expect((await api(`${members}/${viewer.id}`, viewer.cookie, { method: "DELETE" })).status).toBe(
      204,
    );
    expect((await api(`/api/notes/${id}`, viewer.cookie)).status).toBe(404);
    expect((await api(`${members}/${editor.id}`, editor.cookie, { method: "DELETE" })).status).toBe(
      204,
    );
    expect((await listed(editor.cookie)).some((n) => n.id === id)).toBe(false);
    expect((await api(`${members}/${editor.id}`, editor.cookie, { method: "DELETE" })).status).toBe(
      404,
    );
  });

  it.each(["public", "unlisted"])(
    "keeps a %s note readable, as a viewer, for someone who left it",
    async (visibility) => {
      const owner = await account(`leave-${visibility}-owner`);
      const editor = await account(`leave-${visibility}-editor`);
      const id = await createNote(owner, { title: "共有" });
      await addMember(id, owner, editor.email, "editor");
      expect(
        (await api(`/api/notes/${id}`, owner.cookie, { method: "PATCH", body: { visibility } }))
          .status,
      ).toBe(204);
      expect(
        (await api(`/api/notes/${id}/members/${editor.id}`, editor.cookie, { method: "DELETE" }))
          .status,
      ).toBe(204);
      const res = await api(`/api/notes/${id}`, editor.cookie);
      expect(res.status).toBe(200);
      expect(((await res.json()) as { role: string }).role).toBe("viewer");
    },
  );

  it("still does not let a member change their own role", async () => {
    const owner = await account("leave-role-owner");
    const editor = await account("leave-role-editor");
    const id = await createNote(owner, { title: "共有" });
    await addMember(id, owner, editor.email, "editor");
    const res = await api(`/api/notes/${id}/members/${editor.id}`, editor.cookie, {
      method: "PATCH",
      body: { role: "viewer" },
    });
    expect(res.status).toBe(403);
  });
});
