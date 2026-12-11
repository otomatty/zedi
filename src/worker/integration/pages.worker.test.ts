import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { api, me, signIn, uniqueEmail } from "./helpers";

type PageItem = { id: string; title: string; preview: string; updatedAt: number };
type PageList = { items: PageItem[]; nextCursor: string | null; total: number };

async function createPage(cookie: string, noteId: string, title: string): Promise<string> {
  const res = await api(`/api/notes/${noteId}/pages`, cookie, { method: "POST", body: { title } });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function search(cookie: string, q: string): Promise<string[]> {
  const res = await api(`/api/search?q=${encodeURIComponent(q)}`, cookie);
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: PageItem[] }).items.map((i) => i.title);
}

describe("pages API on D1", () => {
  it("lists pages newest-first with a keyset cursor and a trigger-maintained total", async () => {
    const cookie = await signIn(uniqueEmail("list"));
    const { defaultNoteId } = await me(cookie);
    for (const title of ["p1", "p2", "p3", "p4", "p5"])
      await createPage(cookie, defaultNoteId, title);

    const titles: string[] = [];
    let cursor: string | null = null;
    let total = 0;
    do {
      const query: string = cursor ? `&cursor=${cursor}` : "";
      const res = await api(`/api/notes/${defaultNoteId}/pages?limit=2${query}`, cookie);
      expect(res.status).toBe(200);
      expect(Number(res.headers.get("x-d1-rows-read"))).toBeGreaterThan(0);
      const body = (await res.json()) as PageList;
      titles.push(...body.items.map((i) => i.title));
      total = body.total;
      cursor = body.nextCursor;
    } while (cursor);

    expect(titles).toEqual(["p5", "p4", "p3", "p2", "p1"]);
    expect(total).toBe(5);
  });

  it("rejects an invalid limit or cursor", async () => {
    const cookie = await signIn(uniqueEmail("invalid"));
    const { defaultNoteId } = await me(cookie);
    expect((await api(`/api/notes/${defaultNoteId}/pages?limit=0`, cookie)).status).toBe(400);
    expect((await api(`/api/notes/${defaultNoteId}/pages?cursor=%%%`, cookie)).status).toBe(400);
  });

  it("searches Japanese with the FTS5 trigram index and falls back to LIKE for short terms", async () => {
    const cookie = await signIn(uniqueEmail("search"));
    const { defaultNoteId } = await me(cookie);
    await createPage(cookie, defaultNoteId, "知識ネットワークの設計");
    await createPage(cookie, defaultNoteId, "Durable Objects 入門");
    await createPage(cookie, defaultNoteId, "AI メモ");

    expect(await search(cookie, "ネットワーク")).toEqual(["知識ネットワークの設計"]);
    expect(await search(cookie, "durable")).toEqual(["Durable Objects 入門"]);
    expect(await search(cookie, "入門")).toEqual(["Durable Objects 入門"]);
    expect(await search(cookie, "AI")).toEqual(["AI メモ"]);
    expect(await search(cookie, "設計 Durable")).toEqual([]);
  });

  it("hides another user's note and pages (404, never 403, so existence does not leak)", async () => {
    const owner = await signIn(uniqueEmail("owner"));
    const { defaultNoteId } = await me(owner);
    const pageId = await createPage(owner, defaultNoteId, "秘密のページ");
    const stranger = await signIn(uniqueEmail("stranger"));

    expect((await api(`/api/pages/${pageId}`, stranger)).status).toBe(404);
    expect((await api(`/api/notes/${defaultNoteId}/pages`, stranger)).status).toBe(404);
    expect(
      (
        await api(`/api/notes/${defaultNoteId}/pages`, stranger, {
          method: "POST",
          body: { title: "x" },
        })
      ).status,
    ).toBe(404);
    expect(await search(stranger, "秘密のページ")).toEqual([]);
  });

  it("lets members read shared pages, and only editors create them", async () => {
    const owner = await signIn(uniqueEmail("sharer"));
    const { defaultNoteId } = await me(owner);
    const pageId = await createPage(owner, defaultNoteId, "共有されたページ");
    const memberEmail = uniqueEmail("member");
    const member = await signIn(memberEmail);

    const add = await api(`/api/notes/${defaultNoteId}/members`, owner, {
      method: "POST",
      body: { email: memberEmail, role: "viewer" },
    });
    expect(add.status).toBe(204);
    expect((await api(`/api/pages/${pageId}`, member)).status).toBe(200);
    expect(await search(member, "共有されたページ")).toEqual(["共有されたページ"]);
    expect(
      (
        await api(`/api/notes/${defaultNoteId}/pages`, member, {
          method: "POST",
          body: { title: "x" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api(`/api/notes/${defaultNoteId}/members`, member, {
          method: "POST",
          body: { email: memberEmail, role: "editor" },
        })
      ).status,
    ).toBe(403);

    await api(`/api/notes/${defaultNoteId}/members`, owner, {
      method: "POST",
      body: { email: memberEmail, role: "editor" },
    });
    expect(
      (
        await api(`/api/notes/${defaultNoteId}/pages`, member, {
          method: "POST",
          body: { title: "編集者のページ" },
        })
      ).status,
    ).toBe(201);
  });

  it("creates a page under a client-generated id exactly once, so offline creations can be retried", async () => {
    const cookie = await signIn(uniqueEmail("offline"));
    const { defaultNoteId } = await me(cookie);
    const id = crypto.randomUUID();
    const post = () =>
      api(`/api/notes/${defaultNoteId}/pages`, cookie, {
        method: "POST",
        body: { id, title: "オフラインで作ったページ" },
      });

    const first = await post();
    const retry = await post();

    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ id });
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ id });
    const list = (await (
      await api(`/api/notes/${defaultNoteId}/pages`, cookie)
    ).json()) as PageList;
    expect(list.items.map((i) => i.id)).toEqual([id]);
    expect(list.total).toBe(1);
  });

  it("refuses a client-generated id that is malformed or already used in another note", async () => {
    const owner = await signIn(uniqueEmail("taken"));
    const other = await signIn(uniqueEmail("taker"));
    const { defaultNoteId: ownerNote } = await me(owner);
    const { defaultNoteId: otherNote } = await me(other);
    const id = crypto.randomUUID();
    const create = (cookie: string, noteId: string, pageId: string) =>
      api(`/api/notes/${noteId}/pages`, cookie, {
        method: "POST",
        body: { id: pageId, title: "x" },
      });
    expect((await create(owner, ownerNote, id)).status).toBe(201);

    expect((await create(other, otherNote, id)).status).toBe(409);
    expect((await create(other, otherNote, "not-a-uuid")).status).toBe(400);
    expect((await api(`/api/pages/${id}`, other)).status).toBe(404);
  });

  it("seeds pages in multi-row batches within D1's bound-parameter limit", async () => {
    const cookie = await signIn(uniqueEmail("seed"));
    const { defaultNoteId } = await me(cookie);
    const res = await api("/api/dev/seed", cookie, { method: "POST", body: { count: 300 } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { inserted: number }).inserted).toBe(300);
    const list = (await (
      await api(`/api/notes/${defaultNoteId}/pages?limit=10`, cookie)
    ).json()) as PageList;
    expect(list.total).toBe(300);
    expect(list.items).toHaveLength(10);
  });
});

describe("request bodies", () => {
  it("answers 400, not 500, when a JSON body is null instead of an object", async () => {
    const cookie = await signIn(uniqueEmail("nullbody"));
    const { defaultNoteId } = await me(cookie);
    const post = (path: string) => api(path, cookie, { method: "POST", body: null });

    expect((await post(`/api/notes/${defaultNoteId}/pages`)).status).toBe(400);
    expect((await post(`/api/notes/${defaultNoteId}/members`)).status).toBe(400);
    expect((await post("/api/dev/seed")).status).toBe(400);
  });

  describe("short-term search is limited to the 1,000 most recently updated pages", () => {
    const TOTAL = 3000;
    async function seed(noteId: string) {
      const base = Date.now();
      // i が小さいほど新しい。1000 未満が「最近の 1,000 件」。
      await env.DB.prepare(
        `INSERT INTO pages (id, note_id, title, preview, content_text, created_at, updated_at, title_key)
         WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ?3)
         SELECT ?1 || i, ?2,
           CASE WHEN i < 1000 THEN 'XK recent' ELSE 'ZQ oldpage' END || ' ' || i,
           '', CASE WHEN i < 1000 THEN 'XK recent' ELSE 'ZQ oldpage' END || ' ' || i,
           ?4 - i * 1000, ?4 - i * 1000, 'k' || i
         FROM n`,
      )
        .bind(`seed-${noteId}-`, noteId, TOTAL - 1, base)
        .run();
    }
    async function searchRaw(cookie: string, q: string) {
      const res = await api(`/api/search?q=${encodeURIComponent(q)}`, cookie);
      expect(res.status).toBe(200);
      return {
        body: (await res.json()) as { items: PageItem[]; recentOnly?: boolean },
        rowsRead: Number(res.headers.get("x-d1-rows-read")),
      };
    }

    it("finds a 2-char term only among the newest 1,000 pages and reports recentOnly", async () => {
      const cookie = await signIn(uniqueEmail("recent"));
      const { defaultNoteId } = await me(cookie);
      await seed(defaultNoteId);

      const recent = await searchRaw(cookie, "XK");
      expect(recent.body.items).toHaveLength(20);
      expect(recent.body.recentOnly).toBe(true);
      const old = await searchRaw(cookie, "ZQ");
      expect(old.body.items).toEqual([]);
      expect(old.body.recentOnly).toBe(true);
    });

    it("applies the 1,000-page limit across all accessible notes", async () => {
      const cookie = await signIn(uniqueEmail("multi"));
      const { defaultNoteId } = await me(cookie);
      const owner = await env.DB.prepare("SELECT owner_id AS id FROM notes WHERE id = ?")
        .bind(defaultNoteId)
        .first<{ id: string }>();
      const second = `second-${defaultNoteId}`;
      await env.DB.prepare(
        "INSERT INTO notes (id, owner_id, title, created_at) VALUES (?, ?, 'b', 0)",
      )
        .bind(second, owner?.id)
        .run();
      const base = Date.now();
      // 各ノート 600 件。更新時刻は交互にして、全体の新しい 1,000 件が両方にまたがるようにする。
      for (const [noteId, offset] of [
        [defaultNoteId, 0],
        [second, 1],
      ] as const) {
        await env.DB.prepare(
          `INSERT INTO pages (id, note_id, title, preview, content_text, created_at, updated_at, title_key)
           WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 599)
           SELECT ?1 || i, ?1, CASE WHEN i < 500 THEN 'ZQ ' ELSE 'XK ' END || i, '', '', ?2 - (i * 2 + ?3) * 1000, ?2 - (i * 2 + ?3) * 1000, 'k' || i
           FROM n`,
        )
          .bind(noteId, base, offset)
          .run();
      }
      expect((await searchRaw(cookie, "ZQ")).body.items).toHaveLength(20);
      // 全体で 1,000 番目より古いのは各ノートの i >= 500 のページ。
      expect((await searchRaw(cookie, "XK")).body.items).toEqual([]);
    });

    it("searches every page when a term has 3 or more characters", async () => {
      const cookie = await signIn(uniqueEmail("long"));
      const { defaultNoteId } = await me(cookie);
      await seed(defaultNoteId);

      const found = await searchRaw(cookie, "oldpage");
      expect(found.body.items).toHaveLength(20);
      expect(found.body.recentOnly).toBe(false);
      const mixed = await searchRaw(cookie, "ZQ oldpage");
      expect(mixed.body.items).toHaveLength(20);
      expect(mixed.body.recentOnly).toBe(false);
    });

    it("caps rows read for a missing short term near 1,000 regardless of page count", async () => {
      const cookie = await signIn(uniqueEmail("cost"));
      const { defaultNoteId } = await me(cookie);
      await seed(defaultNoteId);

      const { rowsRead, body } = await searchRaw(cookie, "QQ");
      expect(body.items).toEqual([]);
      expect(rowsRead).toBeGreaterThan(0);
      expect(rowsRead).toBeLessThan(1500);
    });
  });
});
