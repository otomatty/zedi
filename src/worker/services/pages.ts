import type { ConnectionsResponse, PageCard, TagListResponse } from "../../shared/types";
import { chunkForParams } from "../db/chunk";
import type { PageCursor } from "../db/cursor";
import type { SearchPlan } from "../db/searchPlan";
import { normalizePageKey } from "../realtime/pageIndex";
import { addCost, type D1Cost } from "./cost";

export { newCost, type D1Cost } from "./cost";

export const pageCardColumns =
  "p.id, p.title, p.preview, p.updated_at AS updatedAt, p.pinned_at IS NOT NULL AS pinned, p.thumbnail_url AS thumbnailUrl";

export type PageCardRow = Omit<PageCard, "pinned"> & { pinned: number };

export function toPageCard<T extends PageCardRow>(row: T): Omit<T, "pinned"> & { pinned: boolean } {
  return { ...row, pinned: row.pinned === 1 };
}

export async function listPages(
  db: D1Database,
  noteId: string,
  cursor: PageCursor | null,
  limit: number,
  cost: D1Cost,
  tag?: string,
): Promise<{ items: PageCard[]; next: PageCursor | null; filteredTotal?: number }> {
  const keyset = cursor ? "AND (p.updated_at, p.id) < (?3, ?4)" : "";
  const tagKey = tag === undefined ? undefined : normalizePageKey(tag);
  const tagParam = cursor ? "?5" : "?3";
  const filter =
    tagKey === undefined
      ? ""
      : `AND p.id IN (SELECT page_id FROM page_tags WHERE note_id = ?1 AND tag_key = ${tagParam})`;
  const statement = db
    .prepare(
      `SELECT ${pageCardColumns} FROM pages p
       WHERE p.note_id = ?1 ${keyset} ${filter} ORDER BY p.updated_at DESC, p.id DESC LIMIT ?2`,
    )
    .bind(
      noteId,
      limit + 1,
      ...(cursor ? [cursor.updatedAt, cursor.id] : []),
      ...(tagKey === undefined ? [] : [tagKey]),
    );
  let result: D1Result<PageCardRow>;
  let filteredTotal: number | undefined;
  if (tagKey === undefined) {
    result = await statement.all<PageCardRow>();
  } else {
    const count = db
      .prepare("SELECT COUNT(*) AS total FROM page_tags WHERE note_id = ? AND tag_key = ?")
      .bind(noteId, tagKey);
    const [pageRows, counts] = await db.batch([statement, count]);
    const countRow = counts?.results[0] as { total: number } | undefined;
    if (!pageRows || !counts || !countRow) throw new Error("Missing results for the tag page list");
    result = pageRows as D1Result<PageCardRow>;
    addCost(cost, counts.meta);
    filteredTotal = countRow.total;
  }
  addCost(cost, result.meta);
  const items = result.results.slice(0, limit).map(toPageCard);
  const last = items.at(-1);
  return {
    items,
    next: result.results.length > limit && last ? { updatedAt: last.updatedAt, id: last.id } : null,
    filteredTotal,
  };
}

/** FTS 索引とノートのページ数はトリガーが更新する。クライアント生成の `id` で冪等にし、オフライン作成を再送できる。同じノートに既にあれば `created` は false、別ノートの id か、消したページの id（Durable Object に本文が残る）なら `conflict`。 */
export async function createPage(
  db: D1Database,
  noteId: string,
  title: string,
  cost: D1Cost,
  id: string = crypto.randomUUID(),
): Promise<{ id: string; created: boolean } | { conflict: true }> {
  const now = Date.now();
  const [insert, existing] = await db.batch([
    db
      .prepare(
        `INSERT INTO pages (id, note_id, title, created_at, updated_at, title_key)
         SELECT ?1, ?2, ?3, ?4, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM deleted_page_ids WHERE id = ?1)
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(id, noteId, title, now, normalizePageKey(title)),
    db.prepare("SELECT note_id AS noteId FROM pages WHERE id = ?1").bind(id),
  ]);
  if (insert) addCost(cost, insert.meta);
  if (existing) addCost(cost, existing.meta);
  const owner = (existing?.results[0] as { noteId: string } | undefined)?.noteId;
  if (owner !== noteId) return { conflict: true };
  return { id, created: (insert?.meta.changes ?? 0) > 0 };
}

/** 2 文字以下の語しかない検索で LIKE をかける範囲。D1 は読み取り行数で課金されるため、全ページを読まない。 */
export const SHORT_SEARCH_RECENT_PAGES = 1000;
/** ノートごとに最大 1,000 行読むので、最悪でこの件数 × 1,000 行。D1 のバインド上限(100)にも収める。これを超えるノートは対象外。 */
const SHORT_SEARCH_MAX_NOTES = 60;

/** 長い語は FTS5 MATCH、短い語は LIKE(短い語だけのときは最近更新したページに限る)。 */
export async function searchPages(
  db: D1Database,
  userId: string,
  plan: SearchPlan,
  cost: D1Cost,
  limit = 20,
): Promise<{ items: PageCard[]; recentOnly: boolean }> {
  const params: unknown[] = [userId];
  const like = plan.likes.map((pattern) => {
    params.push(pattern);
    const n = params.length;
    return `AND (p.title LIKE ?${n} ESCAPE '\\' OR p.content_text LIKE ?${n} ESCAPE '\\')`;
  });
  const accessibleNotes = `SELECT id FROM notes WHERE owner_id = ?1 UNION SELECT note_id FROM note_members WHERE user_id = ?1`;
  let sql: string;
  if (plan.match) {
    params.push(plan.match);
    sql = `SELECT ${pageCardColumns} FROM pages_fts f JOIN pages p ON p.seq = f.rowid
           WHERE pages_fts MATCH ?${params.length} AND p.note_id IN (${accessibleNotes}) ${like.join(" ")}
           ORDER BY f.rank LIMIT ${limit}`;
  } else {
    // 複数ノートをまたぐ ORDER BY ... LIMIT は索引を使えず全ページを読むので、ノートごとに上位だけ取る。
    const notes = await db
      .prepare(
        `SELECT a.id FROM (${accessibleNotes}) a
         ORDER BY (SELECT MAX(r.updated_at) FROM pages r WHERE r.note_id = a.id) DESC
         LIMIT ${SHORT_SEARCH_MAX_NOTES}`,
      )
      .bind(userId)
      .all<{ id: string }>();
    addCost(cost, notes.meta);
    if (notes.results.length === 0) return { items: [], recentOnly: true };
    const perNote = notes.results.map(({ id }) => {
      params.push(id);
      return `SELECT * FROM (SELECT * FROM pages WHERE note_id = ?${params.length}
              ORDER BY updated_at DESC, id DESC LIMIT ${SHORT_SEARCH_RECENT_PAGES})`;
    });
    sql = `SELECT ${pageCardColumns}
           FROM (SELECT * FROM (${perNote.join(" UNION ALL ")})
                 ORDER BY updated_at DESC, id DESC LIMIT ${SHORT_SEARCH_RECENT_PAGES}) p
           WHERE 1 = 1 ${like.join(" ")}
           ORDER BY p.updated_at DESC LIMIT ${limit}`;
  }
  const result = await db
    .prepare(sql)
    .bind(...params)
    .all<PageCardRow>();
  addCost(cost, result.meta);
  return { items: result.results.map(toPageCard), recentOnly: !plan.match };
}

export async function listTags(
  db: D1Database,
  noteId: string,
  cost: D1Cost,
): Promise<TagListResponse> {
  const result = await db
    .prepare(
      `SELECT MIN(tag) AS tag, tag_key AS key, COUNT(*) AS count FROM page_tags
       WHERE note_id = ? GROUP BY tag_key ORDER BY count DESC, tag ASC, key ASC LIMIT 100`,
    )
    .bind(noteId)
    .all<TagListResponse["items"][number]>();
  addCost(cost, result.meta);
  return { items: result.results };
}

export async function listPinnedPages(
  db: D1Database,
  noteId: string,
  cost: D1Cost,
): Promise<PageCard[]> {
  const result = await db
    .prepare(
      `SELECT ${pageCardColumns} FROM pages p WHERE p.note_id = ? AND p.pinned_at IS NOT NULL
       ORDER BY p.pinned_at DESC, p.id DESC LIMIT 50`,
    )
    .bind(noteId)
    .all<PageCardRow>();
  addCost(cost, result.meta);
  return result.results.map(toPageCard);
}

export async function setPagePinned(
  db: D1Database,
  pageId: string,
  userId: string,
  pinned: boolean,
  cost: D1Cost,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE pages SET pinned_at = CASE WHEN ?1 IS NULL THEN NULL ELSE COALESCE(pinned_at, ?1) END
       WHERE id = ?2 AND (
         EXISTS (SELECT 1 FROM notes WHERE id = pages.note_id AND owner_id = ?3)
         OR EXISTS (SELECT 1 FROM note_members WHERE note_id = pages.note_id AND user_id = ?3 AND role = 'editor')
       )`,
    )
    .bind(pinned ? Date.now() : null, pageId, userId)
    .run();
  addCost(cost, result.meta);
  return result.meta.changes > 0;
}

export async function getConnections(
  db: D1Database,
  pageId: string,
  noteId: string,
  cost: D1Cost,
): Promise<ConnectionsResponse> {
  const [backlinks, targets, missing] = await Promise.all([
    db
      .prepare(
        `SELECT ${pageCardColumns}
         FROM pages current JOIN page_links l ON l.note_id = current.note_id AND l.target_key = current.title_key
         JOIN pages p ON p.id = l.source_page_id AND p.note_id = current.note_id
         WHERE current.id = ? AND p.id <> current.id
         ORDER BY p.updated_at DESC, p.id DESC LIMIT 50`,
      )
      .bind(pageId)
      .all<PageCardRow>(),
    db
      .prepare(
        `SELECT outgoing.target_key AS key, outgoing.target_title AS title,
                (SELECT id FROM pages WHERE note_id = ?2 AND title_key = outgoing.target_key
                 ORDER BY seq LIMIT 1) AS pageId
         FROM page_links outgoing WHERE outgoing.source_page_id = ?1 AND outgoing.note_id = ?2
         ORDER BY outgoing.rowid LIMIT 20`,
      )
      .bind(pageId, noteId)
      .all<{ key: string; title: string; pageId: string | null }>(),
    db
      .prepare(
        `SELECT outgoing.target_title AS title,
                (SELECT COUNT(*) FROM page_links incoming
                 WHERE incoming.note_id = ?2 AND incoming.target_key = outgoing.target_key) AS usedBy
         FROM page_links outgoing WHERE outgoing.source_page_id = ?1 AND outgoing.note_id = ?2
           AND NOT EXISTS (SELECT 1 FROM pages WHERE note_id = ?2 AND title_key = outgoing.target_key)
         ORDER BY outgoing.rowid`,
      )
      .bind(pageId, noteId)
      .all<ConnectionsResponse["missing"][number]>(),
  ]);
  for (const result of [backlinks, targets, missing]) addCost(cost, result.meta);

  const groups: ConnectionsResponse["groups"] = [];
  if (targets.results.length > 0) {
    const keys = targets.results.map(({ key }) => key);
    const candidates = await db
      .prepare(
        `WITH ranked AS (
           SELECT ${pageCardColumns}, l.target_key AS key,
                  ROW_NUMBER() OVER (PARTITION BY l.target_key ORDER BY p.updated_at DESC, p.id DESC) AS rank
           FROM page_links l JOIN pages p ON p.id = l.source_page_id AND p.note_id = l.note_id
           WHERE l.note_id = ? AND l.target_key IN (${keys.map(() => "?").join(", ")})
             AND p.id <> ? AND p.title_key <> l.target_key
         )
         SELECT id, title, preview, updatedAt, pinned, thumbnailUrl, key
         FROM ranked WHERE rank <= 12 ORDER BY key, rank`,
      )
      .bind(noteId, ...keys, pageId)
      .all<PageCardRow & { key: string }>();
    addCost(cost, candidates.meta);
    const pagesByKey = new Map<string, PageCard[]>();
    for (const { key, ...row } of candidates.results) {
      const card = toPageCard(row);
      const pages = pagesByKey.get(key);
      if (pages) pages.push(card);
      else pagesByKey.set(key, [card]);
    }
    for (const { key, title, pageId: bridgeId } of targets.results) {
      const pages = pagesByKey.get(key);
      if (pages) groups.push({ bridge: { title, pageId: bridgeId }, pages });
    }
  }

  const outgoing: ConnectionsResponse["outgoing"] = [];
  for (const { title, pageId: targetId } of targets.results) {
    if (targetId && targetId !== pageId) outgoing.push({ title, pageId: targetId });
  }

  return {
    backlinks: backlinks.results.map(toPageCard),
    groups,
    outgoing,
    missing: missing.results,
  };
}

const SUBJECTS = [
  "知識ネットワーク",
  "Durable Objects",
  "Cloudflare Workers",
  "読書メモ",
  "設計判断",
  "Hono",
  "Y.js",
  "週次レビュー",
];
const PHRASES = [
  "の要点を整理した",
  "について比較した",
  "を試した結果の",
  "に関する下書きの",
  "を読んで考えた",
];

/** 開発時のみ。D1 の 100 パラメータ上限で分割し、バッチごとに 1 トランザクション。 */
export async function seedPages(
  db: D1Database,
  noteId: string,
  count: number,
  cost: D1Cost,
): Promise<number> {
  const now = Date.now();
  const rows = Array.from({ length: count }, (_, i) => {
    const subject = SUBJECTS[i % SUBJECTS.length] as string;
    const phrase = PHRASES[i % PHRASES.length] as string;
    const title = `${subject} ${i}`;
    const text = `${subject}${phrase}メモ ${i}。WikiLink と タグ #seed${i % 50} を含む本文で、全文検索の計測に使う。`;
    return [
      crypto.randomUUID(),
      noteId,
      title,
      text.slice(0, 120),
      text,
      now - i * 1000,
      now - i * 1000,
      normalizePageKey(title),
    ];
  });
  const statements = chunkForParams(rows, 8).map((chunk) =>
    db
      .prepare(
        `INSERT INTO pages (id, note_id, title, preview, content_text, created_at, updated_at, title_key) VALUES ${chunk
          .map(() => "(?, ?, ?, ?, ?, ?, ?, ?)")
          .join(", ")}`,
      )
      .bind(...chunk.flat()),
  );
  for (let i = 0; i < statements.length; i += 100) {
    const results = await db.batch(statements.slice(i, i + 100));
    results.forEach((r) => addCost(cost, r.meta));
  }
  return rows.length;
}
