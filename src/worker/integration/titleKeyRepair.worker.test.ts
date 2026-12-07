import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { normalizePageKey } from "../realtime/pageIndex";
import {
  repairTitleKeyStatements,
  collectTitleKeyCandidates,
  type TitleKeyCandidate,
  titleKeyCandidatesSql,
} from "../db/titleKeyRepair";
import { api, me, signIn, uniqueEmail } from "./helpers";

async function pageIn(cookie: string, noteId: string, title: string) {
  const res = await api(`/api/notes/${noteId}/pages`, cookie, { method: "POST", body: { title } });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/** 0006 が埋めた状態(SQLite の lower/trim)を再現する。 */
const asMigration0006 = (id: string) =>
  env.DB.prepare("UPDATE pages SET title_key = lower(trim(title)) WHERE id = ?").bind(id).run();

async function readPage(afterSeq: number, limit: number) {
  const { results } = await env.DB.prepare(
    titleKeyCandidatesSql(afterSeq, limit),
  ).all<TitleKeyCandidate>();
  return results;
}

async function candidates(ids: string[]) {
  const rows = await collectTitleKeyCandidates(readPage, 500);
  return rows.filter(({ id }) => ids.includes(id));
}

async function repair(ids: string[]) {
  const statements = repairTitleKeyStatements(await candidates(ids), normalizePageKey);
  if (statements.length) await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
  return statements.length;
}

const titleKey = async (id: string) =>
  (
    await env.DB.prepare("SELECT title_key FROM pages WHERE id = ?").bind(id).first<{
      title_key: string;
    }>()
  )?.title_key;

describe("repairing title_key written by migration 0006", () => {
  it("makes links to full-width titles resolve again, and a second run changes nothing", async () => {
    const cookie = await signIn(uniqueEmail("repair-keys"));
    const { defaultNoteId: noteId } = await me(cookie);
    const target = await pageIn(cookie, noteId, "Ｙ．ｊｓ");
    const spaced = await pageIn(cookie, noteId, "Space");
    // 古いデータはトリムされていないタイトルを持ちうる。
    await env.DB.prepare("UPDATE pages SET title = ? WHERE id = ?")
      .bind("\u3000Space\t", spaced)
      .run();
    const plain = await pageIn(cookie, noteId, "  Plain Title ");
    const quoted = await pageIn(cookie, noteId, "It's\nＡ");
    const source = await pageIn(cookie, noteId, "Source");
    const ids = [target, spaced, plain, quoted];
    for (const id of ids) await asMigration0006(id);
    const key = normalizePageKey("ｙ．ｊｓ");
    await env.DB.prepare(
      "INSERT INTO page_links (source_page_id, note_id, target_key, target_title) VALUES (?, ?, ?, ?)",
    )
      .bind(source, noteId, key, "ｙ．ｊｓ")
      .run();

    const connections = async (pageId: string) =>
      (await (await api(`/api/pages/${pageId}/connections`, cookie)).json()) as {
        backlinks: { id: string }[];
      };
    expect((await connections(target)).backlinks).toEqual([]);

    expect((await candidates(ids)).map(({ id }) => id)).toEqual([target, spaced, quoted]);
    expect(await repair(ids)).toBe(3);

    expect(await titleKey(target)).toBe(key);
    expect(await titleKey(spaced)).toBe("space");
    expect(await titleKey(plain)).toBe("plain title");
    expect(await titleKey(quoted)).toBe("it's\nａ");
    expect((await connections(target)).backlinks.map(({ id }) => id)).toEqual([source]);
    expect(await repair(ids)).toBe(0);
  });

  it("reads a pure ASCII row only when its key is wrong", async () => {
    const cookie = await signIn(uniqueEmail("repair-ascii"));
    const { defaultNoteId: noteId } = await me(cookie);
    const ok = await pageIn(cookie, noteId, "Hello World");
    const empty = await pageIn(cookie, noteId, "Blank Key");
    await env.DB.prepare("UPDATE pages SET title_key = '' WHERE id = ?").bind(empty).run();
    expect((await candidates([ok, empty])).map(({ id }) => id)).toEqual([empty]);
    expect(await repair([ok, empty])).toBe(1);
    expect(await titleKey(empty)).toBe("blank key");
  });

  it("does not touch a page whose title changed after it was read", async () => {
    const cookie = await signIn(uniqueEmail("repair-race"));
    const { defaultNoteId: noteId } = await me(cookie);
    const id = await pageIn(cookie, noteId, "Ａ");
    await asMigration0006(id);
    const statements = repairTitleKeyStatements(await candidates([id]), normalizePageKey);
    await env.DB.prepare("UPDATE pages SET title = 'Ｂ', title_key = 'ｂ' WHERE id = ?")
      .bind(id)
      .run();
    await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
    expect(await titleKey(id)).toBe("ｂ");
  });

  it("writes a title with NUL and control characters back unchanged in the match", async () => {
    const cookie = await signIn(uniqueEmail("repair-nul"));
    const { defaultNoteId: noteId } = await me(cookie);
    const id = await pageIn(cookie, noteId, "Ａ\u0000B\u0001");
    await asMigration0006(id);
    expect(await repair([id])).toBe(1);
    expect(await titleKey(id)).toBe(normalizePageKey("Ａ\u0000B\u0001"));
  });

  it("reads more candidates than one page holds exactly once each, then an empty page", async () => {
    const cookie = await signIn(uniqueEmail("repair-pages"));
    const { defaultNoteId: noteId } = await me(cookie);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const id = await pageIn(cookie, noteId, `Ｐ${i}`);
      await asMigration0006(id);
      ids.push(id);
    }
    const seen: string[] = [];
    let afterSeq = 0;
    for (let guard = 0; guard < 1000; guard++) {
      const page = await readPage(afterSeq, 2);
      if (page.length === 0) break;
      expect(page.length).toBeLessThanOrEqual(2);
      for (const r of page) expect(r.seq).toBeGreaterThan(afterSeq);
      seen.push(...page.map(({ id }) => id));
      afterSeq = (page[page.length - 1] as TitleKeyCandidate).seq;
    }
    expect(seen.filter((id) => ids.includes(id))).toEqual(ids);
    expect(new Set(seen).size).toBe(seen.length);
    expect(await readPage(afterSeq, 2)).toEqual([]);
  });
});
