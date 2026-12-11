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

export async function setPageTitle(
  db: D1Database,
  pageId: string,
  userId: string,
  title: string,
  cost: D1Cost,
  pinned?: boolean,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE pages SET title = ?1, title_key = ?2, updated_at = ?3,
         pinned_at = CASE ?4 WHEN 0 THEN NULL WHEN 1 THEN COALESCE(pinned_at, ?3) ELSE pinned_at END
       WHERE id = ?5 AND (
         EXISTS (SELECT 1 FROM notes WHERE id = pages.note_id AND owner_id = ?6)
         OR EXISTS (SELECT 1 FROM note_members WHERE note_id = pages.note_id AND user_id = ?6 AND role = 'editor')
       )`,
    )
    .bind(
      title,
      normalizePageKey(title),
      Date.now(),
      pinned === undefined ? null : Number(pinned),
      pageId,
      userId,
    )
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
  const resolvedPageId = `COALESCE(
    (SELECT id FROM pages WHERE note_id = l.note_id AND id = l.target_id),
    (SELECT id FROM pages WHERE note_id = l.note_id AND title_key = l.target_key ORDER BY seq LIMIT 1)
  )`;
  const resolvedLinks = `SELECT l.rowid, l.target_key AS key, l.target_title AS title,
                               ${resolvedPageId} AS pageId
                        FROM page_links l WHERE l.source_page_id = ?1 AND l.note_id = ?2`;
  const outgoingLinks = `SELECT rowid, key, title, pageId FROM (
    SELECT *, ROW_NUMBER() OVER (
      PARTITION BY pageId, CASE WHEN pageId IS NULL THEN key END ORDER BY rowid
    ) AS occurrence
    FROM (${resolvedLinks})
  ) WHERE occurrence = 1`;
  // ID とタイトルの候補をそれぞれの複合索引から取得する。
  const candidateLinks = `
    SELECT targets.targetIndex, targets.pageId, l.*
    FROM targets JOIN page_links l ON l.note_id = ?2 AND l.target_id = targets.pageId
    UNION ALL
    SELECT targets.targetIndex, targets.pageId, l.*
    FROM targets JOIN page_links l ON l.note_id = ?2 AND l.target_key = targets.titleKey
  `;
  const [backlinks, targets, missing] = await Promise.all([
    db
      .prepare(
        `WITH targets AS (
           SELECT 0 AS targetIndex, id AS pageId, title_key AS titleKey
           FROM pages WHERE id = ?1 AND note_id = ?2
         ), candidates AS (${candidateLinks})
         SELECT DISTINCT ${pageCardColumns}
         FROM candidates l JOIN pages p ON p.id = l.source_page_id AND p.note_id = l.note_id
         WHERE p.id <> ?1 AND ${resolvedPageId} = l.pageId
         ORDER BY p.updated_at DESC, p.id DESC LIMIT 50`,
      )
      .bind(pageId, noteId)
      .all<PageCardRow>(),
    db
      .prepare(`SELECT key, title, pageId FROM (${outgoingLinks}) ORDER BY rowid LIMIT 20`)
      .bind(pageId, noteId)
      .all<{ key: string; title: string; pageId: string | null }>(),
    db
      .prepare(
        `SELECT outgoing.title,
                (SELECT COUNT(DISTINCT l.source_page_id) FROM page_links l
                 WHERE l.note_id = ?2 AND l.target_key = outgoing.key
                   AND ${resolvedPageId} IS NULL) AS usedBy
         FROM (${outgoingLinks}) outgoing WHERE outgoing.pageId IS NULL
         ORDER BY outgoing.rowid`,
      )
      .bind(pageId, noteId)
      .all<ConnectionsResponse["missing"][number]>(),
  ]);
  for (const result of [backlinks, targets, missing]) addCost(cost, result.meta);

  const groups: ConnectionsResponse["groups"] = [];
  if (targets.results.length > 0) {
    const candidates = await db
      .prepare(
        `WITH targets AS (
           SELECT json_each.key AS targetIndex, value ->> 'pageId' AS pageId,
                  COALESCE(bridge.title_key, value ->> 'key') AS titleKey
           FROM json_each(?3)
           LEFT JOIN pages bridge ON bridge.id = value ->> 'pageId' AND bridge.note_id = ?2
         ), candidates AS (
           ${candidateLinks}
         ), matches AS (
           SELECT DISTINCT ${pageCardColumns}, l.targetIndex
           FROM candidates l JOIN pages p ON p.id = l.source_page_id AND p.note_id = l.note_id
           WHERE p.id <> ?1 AND p.id IS NOT l.pageId AND ${resolvedPageId} IS l.pageId
         ), ranked AS (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY targetIndex ORDER BY updatedAt DESC, id DESC) AS rank
           FROM matches
         )
         SELECT id, title, preview, updatedAt, pinned, thumbnailUrl, targetIndex
         FROM ranked WHERE rank <= 12 ORDER BY targetIndex, rank`,
      )
      .bind(pageId, noteId, JSON.stringify(targets.results))
      .all<PageCardRow & { targetIndex: number }>();
    addCost(cost, candidates.meta);
    const pagesByTarget = new Map<number, PageCard[]>();
    for (const { targetIndex, ...row } of candidates.results) {
      const card = toPageCard(row);
      const pages = pagesByTarget.get(targetIndex);
      if (pages) pages.push(card);
      else pagesByTarget.set(targetIndex, [card]);
    }
    for (const [targetIndex, { title, pageId: bridgeId }] of targets.results.entries()) {
      const pages = pagesByTarget.get(targetIndex);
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
