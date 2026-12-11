import { SELF, env, runInDurableObject } from "cloudflare:test";
import * as encoding from "lib0/encoding";
import { getServerByName } from "partyserver";
import { describe, expect, it } from "vitest";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import type { PageRoom } from "../pageRoom";
import { BASE, api, me, signIn, uniqueEmail } from "./helpers";

async function account(label: string) {
  const email = uniqueEmail(label);
  const cookie = await signIn(email);
  const { user, defaultNoteId } = await me(cookie);
  const row = await env.DB.prepare("SELECT name FROM user WHERE id = ?")
    .bind(user.id)
    .first<{ name: string }>();
  if (!row) throw new Error(`Expected a database user for ${user.id}`);
  return { email, cookie, id: user.id, noteId: defaultNoteId, name: row.name };
}

async function createNote(ownerId: string, title: string, visibility = "private") {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO notes (id, owner_id, title, created_at, visibility) VALUES (?, ?, ?, 1, ?)",
  )
    .bind(id, ownerId, title, visibility)
    .run();
  return id;
}

async function createPage(cookie: string, noteId: string, title: string, updatedAt?: number) {
  const res = await api(`/api/notes/${noteId}/pages`, cookie, { method: "POST", body: { title } });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  if (updatedAt !== undefined) {
    await env.DB.prepare("UPDATE pages SET updated_at = ? WHERE id = ?").bind(updatedAt, id).run();
  }
  return id;
}

async function addMember(noteId: string, owner: string, email: string, role: "editor" | "viewer") {
  const res = await api(`/api/notes/${noteId}/members`, owner, {
    method: "POST",
    body: { email, role },
  });
  expect(res.status).toBe(204);
}

async function read<T = unknown>(path: string, cookie: string): Promise<T> {
  const res = await api(path, cookie);
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}

async function addTag(pageId: string, noteId: string, key: string, tag: string) {
  await env.DB.prepare("INSERT INTO page_tags (page_id, note_id, tag_key, tag) VALUES (?, ?, ?, ?)")
    .bind(pageId, noteId, key, tag)
    .run();
}

async function addLink(
  pageId: string,
  noteId: string,
  key: string,
  title: string,
  targetId: string | null = null,
) {
  await env.DB.prepare(
    "INSERT INTO page_links (source_page_id, note_id, target_key, target_title, target_id) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(pageId, noteId, key, title, targetId)
    .run();
}

type Card = { id: string; pinned: boolean; thumbnailUrl: string | null };
type PageList = { items: Card[]; nextCursor: string | null; total: number };

describe("notes and members", () => {
  it("orders the default note first, then owned notes and shared notes by title", async () => {
    const owner = await account("notes-owner");
    const sharer = await account("notes-sharer");
    await env.DB.prepare("UPDATE notes SET title = 'Zulu' WHERE id = ?").bind(owner.noteId).run();
    const ownedB = await createNote(owner.id, "Birch", "public");
    const ownedA = await createNote(owner.id, "Ash");
    const sharedB = await createNote(sharer.id, "Beech", "unlisted");
    const sharedA = await createNote(sharer.id, "Alder");
    const publicOnly = await createNote(sharer.id, "Accessible public", "public");
    const unlistedOnly = await createNote(sharer.id, "Accessible unlisted", "unlisted");
    await addMember(sharedB, sharer.cookie, owner.email, "viewer");
    await addMember(sharedA, sharer.cookie, owner.email, "editor");
    await createPage(sharer.cookie, sharedA, "Shared page");
    expect((await api(`/api/notes/${publicOnly}`, owner.cookie)).status).toBe(200);
    expect((await api(`/api/notes/${unlistedOnly}`, owner.cookie)).status).toBe(200);

    expect(await read("/api/notes", owner.cookie)).toEqual({
      items: [
        {
          id: owner.noteId,
          title: "Zulu",
          role: "owner",
          visibility: "private",
          pageCount: 0,
          isDefault: true,
          color: null,
          ownerName: owner.name,
        },
        {
          id: ownedA,
          title: "Ash",
          role: "owner",
          visibility: "private",
          pageCount: 0,
          isDefault: false,
          color: null,
          ownerName: owner.name,
        },
        {
          id: ownedB,
          title: "Birch",
          role: "owner",
          visibility: "public",
          pageCount: 0,
          isDefault: false,
          color: null,
          ownerName: owner.name,
        },
        {
          id: sharedA,
          title: "Alder",
          role: "editor",
          visibility: "private",
          pageCount: 1,
          isDefault: false,
          color: null,
          ownerName: sharer.name,
        },
        {
          id: sharedB,
          title: "Beech",
          role: "viewer",
          visibility: "unlisted",
          pageCount: 0,
          isDefault: false,
          color: null,
          ownerName: sharer.name,
        },
      ],
    });
  });

  it("lists the owner first, patches an existing member, and revokes access on removal", async () => {
    const owner = await account("members-owner");
    const member = await account("members-reader");
    const path = `/api/notes/${owner.noteId}/members`;
    const memberPath = `${path}/${member.id}`;
    const ownerItem = { userId: owner.id, email: owner.email, name: owner.name, role: "owner" };
    const memberItem = {
      userId: member.id,
      email: member.email,
      name: member.name,
      role: "viewer",
    };
    await addMember(owner.noteId, owner.cookie, member.email, "viewer");

    expect(await read(path, owner.cookie)).toEqual({ items: [ownerItem, memberItem] });
    expect(
      (await api(memberPath, owner.cookie, { method: "PATCH", body: { role: "editor" } })).status,
    ).toBe(204);
    expect(await read(path, owner.cookie)).toEqual({
      items: [ownerItem, { ...memberItem, role: "editor" }],
    });
    expect((await api(memberPath, owner.cookie, { method: "DELETE" })).status).toBe(204);
    expect(await read(path, owner.cookie)).toEqual({ items: [ownerItem] });
    expect((await api(`/api/notes/${owner.noteId}`, member.cookie)).status).toBe(404);
  });

  it("protects membership details and rejects changes to owners, absent members, and invalid roles", async () => {
    const owner = await account("members-guard-owner");
    const editor = await account("members-guard-editor");
    const outsider = await account("members-guard-outsider");
    const path = `/api/notes/${owner.noteId}/members`;
    await addMember(owner.noteId, owner.cookie, editor.email, "editor");

    expect((await api(path, editor.cookie)).status).toBe(403);
    expect((await api(path, outsider.cookie)).status).toBe(404);
    const patch = { method: "PATCH", body: { role: "viewer" } };
    const remove = { method: "DELETE" };
    expect((await api(`${path}/${editor.id}`, editor.cookie, patch)).status).toBe(403);
    expect((await api(`${path}/${owner.id}`, editor.cookie, remove)).status).toBe(403);
    expect((await api(`${path}/${editor.id}`, outsider.cookie, patch)).status).toBe(404);
    expect((await api(`${path}/${editor.id}`, outsider.cookie, remove)).status).toBe(404);
    expect((await api(`${path}/${owner.id}`, owner.cookie, patch)).status).toBe(400);
    expect((await api(`${path}/${owner.id}`, owner.cookie, remove)).status).toBe(400);
    expect((await api(`${path}/${outsider.id}`, owner.cookie, patch)).status).toBe(404);
    expect((await api(`${path}/${outsider.id}`, owner.cookie, remove)).status).toBe(404);
    expect(
      (
        await api(`${path}/${editor.id}`, owner.cookie, {
          method: "PATCH",
          body: { role: "owner" },
        })
      ).status,
    ).toBe(400);
  });
});

describe("tags and pinned pages", () => {
  it("counts tagged pages in the note and preserves the filtered total across keyset pages", async () => {
    const owner = await account("tags-owner");
    const other = await account("tags-other");
    const first = await createPage(owner.cookie, owner.noteId, "First match", 10);
    const second = await createPage(owner.cookie, owner.noteId, "Second match", 20);
    const unmatched = await createPage(owner.cookie, owner.noteId, "No match", 30);
    const elsewhere = await createPage(other.cookie, other.noteId, "Outside note");
    await addTag(first, owner.noteId, "äpfel", "Äpfel");
    await addTag(second, owner.noteId, "äpfel", "Äpfel");
    await addTag(unmatched, owner.noteId, "cherry", "Cherry");
    await addTag(unmatched, owner.noteId, "banana", "Banana");
    await addTag(elsewhere, other.noteId, "äpfel", "Äpfel");
    const note = `/api/notes/${owner.noteId}`;

    expect(await read(`${note}/tags`, owner.cookie)).toEqual({
      items: [
        { tag: "Äpfel", key: "äpfel", count: 2 },
        { tag: "Banana", key: "banana", count: 1 },
        { tag: "Cherry", key: "cherry", count: 1 },
      ],
    });
    expect((await api(`${note}/tags`, other.cookie)).status).toBe(404);
    const filter = `${note}/pages?limit=1&tag=${encodeURIComponent("  ÄPFEL  ")}`;
    const page1 = await read<PageList>(filter, owner.cookie);
    expect(page1).toMatchObject({
      items: [{ id: second }],
      total: 2,
    });
    if (typeof page1.nextCursor !== "string") throw new Error("Expected a next-page cursor");
    const page2 = await read<PageList>(
      `${filter}&cursor=${encodeURIComponent(page1.nextCursor)}`,
      owner.cookie,
    );
    expect(page2).toMatchObject({ items: [{ id: first }], total: 2, nextCursor: null });
    expect(await read(`${note}/pages?tag=absent`, owner.cookie)).toMatchObject({
      items: [],
      total: 0,
      nextCursor: null,
    });
  });

  it("pins with owner and editor access, orders by pin time, and returns card metadata everywhere", async () => {
    const owner = await account("pins-owner");
    const editor = await account("pins-editor");
    const viewer = await account("pins-viewer");
    const outsider = await account("pins-outsider");
    await addMember(owner.noteId, owner.cookie, editor.email, "editor");
    await addMember(owner.noteId, owner.cookie, viewer.email, "viewer");
    const first = await createPage(owner.cookie, owner.noteId, "Needle first", 20);
    const second = await createPage(owner.cookie, owner.noteId, "Needle second", 10);
    const image = "/uploads/card.png";
    const path = `/api/notes/${owner.noteId}`;
    const patch = (id: string, cookie: string, pinned: unknown) =>
      api(`/api/pages/${id}`, cookie, { method: "PATCH", body: { pinned } });

    const firstPath = `/api/pages/${first}`;
    const unpinned = { id: first, pinned: false, thumbnailUrl: null };
    expect(await read(firstPath, owner.cookie)).toMatchObject(unpinned);
    expect(await read(`${path}/pinned`, viewer.cookie)).toEqual({ items: [] });
    expect((await patch(first, viewer.cookie, true)).status).toBe(403);
    expect((await patch(first, outsider.cookie, true)).status).toBe(404);
    expect((await patch(first, owner.cookie, "true")).status).toBe(400);
    expect((await api(`${path}/pinned`, outsider.cookie)).status).toBe(404);
    expect(await read(firstPath, owner.cookie)).toMatchObject(unpinned);

    expect((await patch(first, owner.cookie, true)).status).toBe(204);
    expect(await read(firstPath, owner.cookie)).toMatchObject({ ...unpinned, pinned: true });
    await env.DB.prepare("UPDATE pages SET pinned_at = 1, thumbnail_url = ? WHERE id = ?")
      .bind(image, first)
      .run();
    expect((await patch(second, editor.cookie, true)).status).toBe(204);

    const card1 = { id: first, pinned: true, thumbnailUrl: image };
    const card2 = { id: second, pinned: true, thumbnailUrl: null };
    expect(await read(`${path}/pinned`, viewer.cookie)).toMatchObject({ items: [card2, card1] });
    expect(await read(`${path}/pages`, viewer.cookie)).toMatchObject({ items: [card1, card2] });
    const search = await read<{ items: Card[] }>("/api/search?q=Needle", viewer.cookie);
    expect(search.items).toHaveLength(2);
    expect(search.items).toEqual(
      expect.arrayContaining([expect.objectContaining(card1), expect.objectContaining(card2)]),
    );
    expect(await read(firstPath, viewer.cookie)).toMatchObject(card1);

    expect((await patch(first, editor.cookie, false)).status).toBe(204);
    expect(await read(`${path}/pinned`, owner.cookie)).toMatchObject({ items: [card2] });
    expect(await read(firstPath, owner.cookie)).toMatchObject({ ...card1, pinned: false });
  });
});

describe("page titles", () => {
  it("updates the title, search index, and link resolution for an editor", async () => {
    const owner = await account("rename-owner");
    const editor = await account("rename-editor");
    const note = owner.noteId;
    await addMember(note, owner.cookie, editor.email, "editor");
    const target = await createPage(owner.cookie, note, "Original", 1);
    const source = await createPage(owner.cookie, note, "References");
    await addLink(source, note, "original", "Original");
    await addLink(source, note, "renamed", "RENAMED");
    const path = `/api/pages/${target}`;
    const links = `/api/pages/${source}/connections`;
    expect(await read(links, editor.cookie)).toMatchObject({
      outgoing: [{ title: "Original", pageId: target }],
      missing: [{ title: "RENAMED", usedBy: 1 }],
    });

    const result = await api(path, editor.cookie, {
      method: "PATCH",
      body: { title: "  Renamed  " },
    });

    expect(result.status).toBe(204);
    const detail = await read<{ title: string; updatedAt: number }>(path, editor.cookie);
    expect(detail.title).toBe("Renamed");
    expect(detail.updatedAt).toBeGreaterThan(1);
    expect(await read("/api/search?q=Renamed", editor.cookie)).toMatchObject({
      items: [{ id: target, title: "Renamed" }],
    });
    expect(await read("/api/search?q=Original", editor.cookie)).toMatchObject({ items: [] });
    expect(await read(links, editor.cookie)).toMatchObject({
      outgoing: [{ title: "RENAMED", pageId: target }],
      missing: [{ title: "Original", usedBy: 1 }],
    });
  });

  it("accepts a 200-character title and a pin update in the same request", async () => {
    const owner = await account("rename-pin");
    const id = await createPage(owner.cookie, owner.noteId, "Original");
    const path = `/api/pages/${id}`;
    const title = "x".repeat(200);

    const result = await api(path, owner.cookie, {
      method: "PATCH",
      body: { title, pinned: true },
    });

    expect(result.status).toBe(204);
    expect(await read(path, owner.cookie)).toMatchObject({ title, pinned: true });
  });

  it("rejects invalid patches without changing the page", async () => {
    const owner = await account("rename-invalid");
    const id = await createPage(owner.cookie, owner.noteId, "Original");
    const path = `/api/pages/${id}`;
    const patch = (body: Record<string, unknown>) =>
      api(path, owner.cookie, { method: "PATCH", body });

    const empty = await patch({ title: "   ", pinned: true });
    const tooLong = await patch({ title: "x".repeat(201) });
    const wrongTitleType = await patch({ title: 42, pinned: true });
    const wrongPinType = await patch({ title: "Renamed", pinned: "true" });
    const noFields = await patch({});

    expect([
      empty.status,
      tooLong.status,
      wrongTitleType.status,
      wrongPinType.status,
      noFields.status,
    ]).toEqual([400, 400, 400, 400, 400]);
    expect(await empty.json()).toEqual({ error: "invalid title" });
    expect(await tooLong.json()).toEqual({ error: "invalid title" });
    expect(await read(path, owner.cookie)).toMatchObject({ title: "Original", pinned: false });
  });

  it("forbids viewers and hides private pages from outsiders", async () => {
    const owner = await account("rename-private");
    const viewer = await account("rename-viewer");
    const outsider = await account("rename-outsider");
    await addMember(owner.noteId, owner.cookie, viewer.email, "viewer");
    const id = await createPage(owner.cookie, owner.noteId, "Original");
    const path = `/api/pages/${id}`;
    const patch = { method: "PATCH", body: { title: "Renamed" } };

    expect((await api(path, viewer.cookie, patch)).status).toBe(403);
    expect((await api(path, outsider.cookie, patch)).status).toBe(404);
    expect(await read(path, owner.cookie)).toMatchObject({ title: "Original" });
  });
});

describe("page connections", () => {
  it("keeps ID links connected after a rename and resolves legacy links by title", async () => {
    const { cookie, noteId } = await account("links-rename-id");
    const target = await createPage(cookie, noteId, "Original");
    const source = await createPage(cookie, noteId, "Source");
    await addLink(source, noteId, "original", "Original", target);
    const rename = await api(`/api/pages/${target}`, cookie, {
      method: "PATCH",
      body: { title: "Renamed" },
    });
    expect(rename.status).toBe(204);

    const connections = (id: string) => read(`/api/pages/${id}/connections`, cookie);
    expect(await connections(source)).toMatchObject({
      outgoing: [{ title: "Original", pageId: target }],
      missing: [],
    });
    expect(await connections(target)).toMatchObject({ backlinks: [{ id: source }] });

    const replacement = await createPage(cookie, noteId, "Original");
    const legacy = await createPage(cookie, noteId, "Legacy");
    await addLink(legacy, noteId, "original", "ORIGINAL");
    expect(await connections(source)).toMatchObject({
      outgoing: [{ title: "Original", pageId: target }],
      missing: [],
    });
    expect(await connections(legacy)).toMatchObject({
      outgoing: [{ title: "ORIGINAL", pageId: replacement }],
      missing: [],
    });
    expect(await connections(replacement)).toMatchObject({ backlinks: [{ id: legacy }] });
  });

  it("keeps both same-title links after a rename and groups each destination separately", async () => {
    const { cookie, noteId } = await account("links-reused-title");
    const original = await createPage(cookie, noteId, "Old");
    const source = await createPage(cookie, noteId, "Source", 20);
    const renamedReference = await createPage(cookie, noteId, "Renamed reference");
    const oldReference = await createPage(cookie, noteId, "Old reference", 10);
    await addLink(source, noteId, "old", "OLD", original);
    const rename = await api(`/api/pages/${original}`, cookie, {
      method: "PATCH",
      body: { title: "New" },
    });
    expect(rename.status).toBe(204);
    const replacement = await createPage(cookie, noteId, "Old");
    await addLink(source, noteId, "old", "Old", replacement);
    await addLink(source, noteId, "old", "old");
    await addLink(renamedReference, noteId, "new", "New");
    await addLink(oldReference, noteId, "old", "Old");

    const connections = (id: string) => read(`/api/pages/${id}/connections`, cookie);
    expect(await connections(source)).toMatchObject({
      outgoing: [
        { title: "OLD", pageId: original },
        { title: "Old", pageId: replacement },
      ],
      missing: [],
      groups: [
        { bridge: { title: "OLD", pageId: original }, pages: [{ id: renamedReference }] },
        { bridge: { title: "Old", pageId: replacement }, pages: [{ id: oldReference }] },
      ],
    });
    expect(await connections(replacement)).toMatchObject({
      backlinks: [{ id: source }, { id: oldReference }],
    });
  });

  it("resolves duplicate titles by creation order unless an ID selects the other page", async () => {
    const { cookie, noteId } = await account("links-duplicate-title");
    const first = await createPage(cookie, noteId, "Same Title", 10);
    const second = await createPage(cookie, noteId, "Same Title", 20);
    const legacy = await createPage(cookie, noteId, "Legacy");
    const selected = await createPage(cookie, noteId, "Selected");
    await addLink(legacy, noteId, "same title", "Same Title");
    await addLink(selected, noteId, "same title", "Same Title", second);

    const connections = (id: string) => read(`/api/pages/${id}/connections`, cookie);
    expect(await connections(legacy)).toMatchObject({
      outgoing: [{ title: "Same Title", pageId: first }],
    });
    expect(await connections(selected)).toMatchObject({
      outgoing: [{ title: "Same Title", pageId: second }],
    });
    expect(await connections(first)).toMatchObject({ backlinks: [{ id: legacy }] });
    expect(await connections(second)).toMatchObject({ backlinks: [{ id: selected }] });
  });

  it("falls back to title for external and nonexistent IDs and counts only unresolved uses", async () => {
    const { id, cookie, noteId } = await account("links-fallback-id");
    const otherNote = await createNote(id, "Other note");
    const external = await createPage(cookie, otherNote, "External");
    const target = await createPage(cookie, noteId, "Local");
    const source = await createPage(cookie, noteId, "Source");
    const resolved = await createPage(cookie, noteId, "Resolved");
    const unresolved = await createPage(cookie, noteId, "Unresolved");
    await addLink(source, noteId, "local", "Local", external);
    await addLink(source, noteId, "absent", "Absent", crypto.randomUUID());
    await addLink(source, noteId, "absent", "ABSENT");
    await addLink(resolved, noteId, "local", "LOCAL", crypto.randomUUID());
    await addLink(resolved, noteId, "absent", "Absent", target);
    await addLink(unresolved, noteId, "absent", "ABSENT", external);

    expect(await read(`/api/pages/${source}/connections`, cookie)).toMatchObject({
      outgoing: [{ title: "Local", pageId: target }],
      missing: [{ title: "Absent", usedBy: 2 }],
      groups: [
        { bridge: { title: "Local", pageId: target }, pages: [{ id: resolved }] },
        { bridge: { title: "Absent", pageId: null }, pages: [{ id: unresolved }] },
      ],
    });
    expect(await read(`/api/pages/${resolved}/connections`, cookie)).toMatchObject({
      outgoing: [{ title: "LOCAL", pageId: target }],
      missing: [],
    });
    const { backlinks } = await read<{ backlinks: Card[] }>(
      `/api/pages/${target}/connections`,
      cookie,
    );
    expect(backlinks.map((page) => page.id).sort()).toEqual([source, resolved].sort());
  });

  it("groups links by resolved page even when their titles differ", async () => {
    const { cookie, noteId } = await account("links-bridge-id");
    const source = await createPage(cookie, noteId, "Source");
    const target = await createPage(cookie, noteId, "Current");
    const otherTarget = await createPage(cookie, noteId, "Other target");
    const alias = await createPage(cookie, noteId, "Alias", 10);
    const legacy = await createPage(cookie, noteId, "Legacy", 20);
    const different = await createPage(cookie, noteId, "Different", 30);
    const sameKeyDifferentId = await createPage(cookie, noteId, "Same key, different ID", 40);
    await addLink(source, noteId, "original", "Original", target);
    await addLink(alias, noteId, "another title", "Another title", target);
    await addLink(legacy, noteId, "current", "Current");
    await addLink(different, noteId, "original", "Original", otherTarget);
    await addLink(sameKeyDifferentId, noteId, "current", "Current", otherTarget);
    await addLink(target, noteId, "original", "Original", target);

    expect(await read(`/api/pages/${source}/connections`, cookie)).toMatchObject({
      groups: [
        { bridge: { title: "Original", pageId: target }, pages: [{ id: legacy }, { id: alias }] },
      ],
    });
  });

  it("returns ordered backlinks and bridge groups with same-note missing-link usage", async () => {
    const owner = await account("links-owner");
    const viewer = await account("links-viewer");
    const outsider = await account("links-outsider");
    await addMember(owner.noteId, owner.cookie, viewer.email, "viewer");
    const note = owner.noteId;
    const start = await createPage(owner.cookie, note, "  ÄncHOR  ", 10);
    const bridge = await createPage(owner.cookie, note, "Zèbre", 20);
    const empty = await createPage(owner.cookie, note, "Empty bridge", 30);
    const older = await createPage(owner.cookie, note, "Older backlink", 40);
    const newer = await createPage(owner.cookie, note, "Newer backlink", 50);
    const external = await createPage(outsider.cookie, outsider.noteId, "Absent");
    const externalLink = await createPage(outsider.cookie, outsider.noteId, "External link");

    await addLink(start, note, "zèbre", "ZÈBRE");
    await addLink(start, note, "absent", "Absent");
    await addLink(start, note, "änchor", "Änchor");
    await addLink(start, note, "empty bridge", "Empty bridge");
    await addLink(older, note, "änchor", "Änchor");
    await addLink(newer, note, "änchor", "Änchor");
    await addLink(older, note, "zèbre", "Zèbre");
    await addLink(newer, note, "zèbre", "Zèbre");
    await addLink(bridge, note, "zèbre", "Zèbre");
    await addLink(older, note, "absent", "Absent");
    await addLink(externalLink, outsider.noteId, "änchor", "Änchor");
    await addLink(external, outsider.noteId, "absent", "Absent");

    const path = `/api/pages/${start}/connections`;
    const olderCard = { id: older, pinned: false, thumbnailUrl: null };
    const newerCard = { id: newer, pinned: false, thumbnailUrl: null };
    expect(await read(path, viewer.cookie)).toMatchObject({
      backlinks: [newerCard, olderCard],
      groups: [
        { bridge: { title: "ZÈBRE", pageId: bridge }, pages: [newerCard, olderCard] },
        { bridge: { title: "Absent", pageId: null }, pages: [olderCard] },
        { bridge: { title: "Änchor", pageId: start }, pages: [newerCard, olderCard] },
      ],
      outgoing: [
        { title: "ZÈBRE", pageId: bridge },
        { title: "Empty bridge", pageId: empty },
      ],
      missing: [{ title: "Absent", usedBy: 2 }],
    });
    expect((await api(path, outsider.cookie)).status).toBe(404);
  });

  it("replaces and caps the saved index for WebSocket updates, including markup-only changes", async () => {
    const owner = await account("links-save");
    const id = await createPage(owner.cookie, owner.noteId, "Realtime index");
    const res = await SELF.fetch(`${BASE}/parties/page-room/${id}`, {
      headers: { upgrade: "websocket", origin: BASE, cookie: owner.cookie },
    });
    expect(res.status).toBe(101);
    const socket = res.webSocket;
    if (!socket) throw new Error("Expected a WebSocket from the room upgrade");
    socket.accept();
    const stub = await getServerByName(env.PageRoom as DurableObjectNamespace<PageRoom>, id);
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("default");

    const save = async (
      title: string,
      tag: string,
      {
        imageUrl,
        overLimit,
        unmarkTag,
        targetId,
      }: {
        imageUrl?: string;
        overLimit?: boolean;
        unmarkTag?: boolean;
        targetId?: string;
      } = {},
    ) => {
      const paragraph = new Y.XmlElement("paragraph");
      const link = new Y.XmlElement("wikiLink");
      link.setAttribute("title", title);
      if (targetId) link.setAttribute("targetId", targetId);
      const text = new Y.XmlText();
      text.insert(0, `#${tag}`, unmarkTag ? {} : { tag: {} });
      paragraph.insert(0, [link, text]);
      if (imageUrl) {
        const image = new Y.XmlElement("image");
        image.setAttribute("src", imageUrl);
        paragraph.insert(2, [image]);
      }
      if (overLimit) {
        for (let i = 1; i <= 500; i += 1) {
          const extraLink = new Y.XmlElement("wikiLink");
          extraLink.setAttribute("title", `Link ${i}`);
          paragraph.push([extraLink]);
        }
        for (let i = 1; i <= 200; i += 1) {
          const extraTag = new Y.XmlText();
          extraTag.insert(0, `#Tag${i}`, { tag: {} });
          paragraph.push([extraTag]);
        }
      }
      doc.transact(() => {
        fragment.delete(0, fragment.length);
        fragment.insert(0, [paragraph]);
      });
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 0);
      syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(doc));
      socket.send(encoding.toUint8Array(encoder));

      await expect
        .poll(() =>
          runInDurableObject(stub, (room) => room.document.getXmlFragment("default").toString()),
        )
        .toBe(fragment.toString());
      await runInDurableObject(stub, (room) => room.onSave());
    };

    async function stored() {
      const page = await env.DB.prepare(
        "SELECT thumbnail_url, content_text FROM pages WHERE id = ?",
      )
        .bind(id)
        .first<{ thumbnail_url: string | null; content_text: string }>();
      const links = await env.DB.prepare(
        "SELECT note_id, target_key, target_title FROM page_links WHERE source_page_id = ? ORDER BY target_key",
      )
        .bind(id)
        .all();
      const tags = await env.DB.prepare(
        "SELECT note_id, tag_key, tag FROM page_tags WHERE page_id = ?",
      )
        .bind(id)
        .all();
      return { page, links: links.results, tags: tags.results };
    }

    try {
      const targetId = await createPage(owner.cookie, owner.noteId, "Zèbre");
      const replacementId = await createPage(owner.cookie, owner.noteId, "New target");
      const storedTargetId = () =>
        env.DB.prepare(
          "SELECT target_id FROM page_links WHERE source_page_id = ? AND target_key = ?",
        )
          .bind(id, "zèbre")
          .first<string>("target_id");
      await save("  ZÈBRE  ", "Äpfel", { imageUrl: "/first.png", targetId });
      expect(await stored()).toMatchObject({
        page: { thumbnail_url: "/first.png" },
        links: [{ note_id: owner.noteId, target_key: "zèbre", target_title: "ZÈBRE" }],
        tags: [{ note_id: owner.noteId, tag_key: "äpfel", tag: "Äpfel" }],
      });
      expect(await storedTargetId()).toBe(targetId);
      await save("  ZÈBRE  ", "Äpfel", { imageUrl: "/first.png", targetId: replacementId });
      expect(await storedTargetId()).toBe(replacementId);

      await save("Second", "Berry", { overLimit: true });
      const replacement = await stored();
      expect(replacement.page).toMatchObject({ thumbnail_url: null });
      expect(replacement.links).toHaveLength(500);
      expect(replacement.links).toEqual(
        expect.arrayContaining([
          { note_id: owner.noteId, target_key: "second", target_title: "Second" },
          { note_id: owner.noteId, target_key: "link 499", target_title: "Link 499" },
        ]),
      );
      expect(replacement.links).not.toContainEqual(
        expect.objectContaining({ target_key: "zèbre" }),
      );
      expect(replacement.links).not.toContainEqual(
        expect.objectContaining({ target_key: "link 500" }),
      );
      expect(replacement.tags).toHaveLength(200);
      expect(replacement.tags).toEqual(
        expect.arrayContaining([
          { note_id: owner.noteId, tag_key: "berry", tag: "Berry" },
          { note_id: owner.noteId, tag_key: "tag199", tag: "Tag199" },
        ]),
      );
      expect(replacement.tags).not.toContainEqual(expect.objectContaining({ tag_key: "äpfel" }));
      expect(replacement.tags).not.toContainEqual(expect.objectContaining({ tag_key: "tag200" }));

      await save("Second", "Berry", { overLimit: true, imageUrl: "/updated.png", unmarkTag: true });
      const markupOnly = await stored();
      expect(markupOnly.page).toEqual({
        content_text: replacement.page?.content_text,
        thumbnail_url: "/updated.png",
      });
      expect(markupOnly.links).toEqual(replacement.links);
      expect(markupOnly.tags).toHaveLength(200);
      expect(markupOnly.tags).not.toContainEqual(expect.objectContaining({ tag_key: "berry" }));
      expect(markupOnly.tags).toContainEqual({
        note_id: owner.noteId,
        tag_key: "tag200",
        tag: "Tag200",
      });
    } finally {
      socket.close(1000);
      doc.destroy();
    }
  });
});
