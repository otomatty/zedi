import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import type { StorageAdapter } from "./StorageAdapter";
import type { PageMetadata, Link, GhostLink, LinkType, SearchResult } from "./types";

const DB_NAME_PREFIX = "zedi-storage-";
// v2: add `noteId` column on `my_pages` to mirror Aurora `pages.note_id`
//     (issue #713). v1 rows are upgraded in place by `onupgradeneeded` —
//     existing rows are personal pages, so `noteId = null` is the correct
//     backfill value.
// v3: add `linkType` to `my_links` / `my_ghost_links` (issue #725 Phase 1).
//     Key paths change to include `linkType` so the same (source, target)
//     pair can hold independent wiki and tag edges. Existing rows are
//     backfilled to `linkType: 'wiki'` — see `migrateLinksToV3`.
//
// v2: `pages.note_id` (issue #713) を反映するため `my_pages` に `noteId` 列を
// 追加。v1 の既存行は全て個人ページなので、`onupgradeneeded` で `noteId = null`
// を埋めれば移行完了。
// v3: `my_links` / `my_ghost_links` に `linkType` を追加（issue #725 Phase 1）。
// 同一 (source, target) ペアでも WikiLink エッジとタグエッジを独立に保持できる
// よう、キーパスに `linkType` を含める。既存行は `linkType: 'wiki'` で埋め直す。
const DB_VERSION = 3;
const YDOC_NAME_PREFIX = "zedi-doc-";

interface StoredPage {
  id: string;
  ownerId: string;
  /** 新規行は常に非 null。旧個人ページ時代の行は `null` のまま残り得る（Issue #1020）。 */
  noteId: string | null;
  sourcePageId: string | null;
  title: string | null;
  contentPreview: string | null;
  thumbnailUrl: string | null;
  sourceUrl: string | null;
  createdAt: number;
  updatedAt: number;
  isDeleted: boolean;
}

interface StoredLink {
  sourceId: string;
  targetId: string;
  linkType: LinkType;
  createdAt: number;
}

interface StoredGhostLink {
  linkText: string;
  sourcePageId: string;
  linkType: LinkType;
  createdAt: number;
  originalTargetPageId?: string | null;
  originalNoteId?: string | null;
}

interface MetaRow {
  key: string;
  value: number;
}

function pageToStored(p: PageMetadata): StoredPage {
  return {
    id: p.id,
    ownerId: p.ownerId,
    noteId: p.noteId,
    sourcePageId: p.sourcePageId ?? null,
    title: p.title ?? null,
    contentPreview: p.contentPreview ?? null,
    thumbnailUrl: p.thumbnailUrl ?? null,
    sourceUrl: p.sourceUrl ?? null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    isDeleted: p.isDeleted,
  };
}

/** `noteId` が `null` / 未設定の旧行は、`reassignNullNotePages` で移行するまで読み出し対象から外す（Issue #1020）。 */
function hasNoteId(s: StoredPage): s is StoredPage & { noteId: string } {
  return typeof s.noteId === "string";
}

function storedToPage(s: StoredPage & { noteId: string }): PageMetadata {
  return { ...s };
}

function ensureDb(): Promise<IDBDatabase> {
  if (!adapterDb)
    throw new Error("IndexedDBStorageAdapter: not initialized. Call initialize(userId) first.");
  return Promise.resolve(adapterDb);
}

function openDb(userId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME_PREFIX + userId, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      const tx = (event.target as IDBOpenDBRequest).transaction;
      if (!db.objectStoreNames.contains("my_pages")) {
        const pages = db.createObjectStore("my_pages", { keyPath: "id" });
        pages.createIndex("updated_at", "updatedAt", { unique: false });
        pages.createIndex("created_at", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("my_links")) {
        const links = db.createObjectStore("my_links", {
          keyPath: ["sourceId", "targetId", "linkType"],
        });
        links.createIndex("by_source", "sourceId", { unique: false });
        links.createIndex("by_target", "targetId", { unique: false });
        links.createIndex("by_source_type", ["sourceId", "linkType"], { unique: false });
      }
      if (!db.objectStoreNames.contains("my_ghost_links")) {
        const ghost = db.createObjectStore("my_ghost_links", {
          keyPath: ["linkText", "sourcePageId", "linkType"],
        });
        ghost.createIndex("by_source", "sourcePageId", { unique: false });
        ghost.createIndex("by_source_type", ["sourcePageId", "linkType"], { unique: false });
      }
      if (!db.objectStoreNames.contains("search_index")) {
        db.createObjectStore("search_index", { keyPath: "pageId" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("ydoc_versions")) {
        db.createObjectStore("ydoc_versions", { keyPath: "pageId" });
      }

      // v2 (issue #713): backfill `noteId = null` on existing rows and add a
      // `by_note` index so future queries can scope by note. v1 only ever
      // stored personal pages, so `null` is the correct historical value.
      //
      // v2 (issue #713): 既存行は全て個人ページなので `noteId = null` を埋め、
      // 将来のクエリで note 単位に絞れるよう `by_note` index を作る。
      if (event.oldVersion < 2 && tx) {
        const pagesStore = tx.objectStore("my_pages");
        if (!pagesStore.indexNames.contains("by_note")) {
          pagesStore.createIndex("by_note", "noteId", { unique: false });
        }
        const cursorReq = pagesStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const row = cursor.value as Partial<StoredPage>;
          if (row.noteId === undefined) {
            cursor.update({ ...row, noteId: null });
          }
          cursor.continue();
        };
      }

      // v3 (issue #725 Phase 1): recreate `my_links` / `my_ghost_links` with a
      // wider key path (`linkType` appended) and backfill existing rows with
      // `linkType: 'wiki'`. IndexedDB cannot mutate an existing keyPath, so we
      // read, delete, recreate, and re-insert.
      //
      // v3 (issue #725 Phase 1): `my_links` / `my_ghost_links` のキーパスに
      // `linkType` を足す必要があるが、IndexedDB はキーパスを変えられないので、
      // 一旦読み出し → ストア再作成 → `linkType: 'wiki'` で書き戻す。
      if (event.oldVersion < 3 && tx) {
        migrateLinkStoreToV3(db, tx, "my_links", ["sourceId", "targetId"], (row) => ({
          store: "my_links",
          keyPath: ["sourceId", "targetId", "linkType"],
          indexes: [
            { name: "by_source", keyPath: "sourceId" },
            { name: "by_target", keyPath: "targetId" },
            { name: "by_source_type", keyPath: ["sourceId", "linkType"] },
          ],
          value: { ...row, linkType: "wiki" as LinkType },
        }));
        migrateLinkStoreToV3(db, tx, "my_ghost_links", ["linkText", "sourcePageId"], (row) => ({
          store: "my_ghost_links",
          keyPath: ["linkText", "sourcePageId", "linkType"],
          indexes: [
            { name: "by_source", keyPath: "sourcePageId" },
            { name: "by_source_type", keyPath: ["sourcePageId", "linkType"] },
          ],
          value: { ...row, linkType: "wiki" as LinkType },
        }));
      }
    };
  });
}

interface V3StoreSpec<TRow> {
  store: string;
  keyPath: string[];
  indexes: { name: string; keyPath: string | string[] }[];
  value: TRow;
}

/** version-change transaction 内で完結させ、中途半端な状態を残さない。 */
function migrateLinkStoreToV3<TRow extends Record<string, unknown>>(
  db: IDBDatabase,
  tx: IDBTransaction,
  storeName: string,
  _oldKeyPath: string[],
  mapRow: (row: TRow) => V3StoreSpec<TRow>,
): void {
  if (!db.objectStoreNames.contains(storeName)) return;
  const oldStore = tx.objectStore(storeName);
  const getAllReq = oldStore.getAll();
  getAllReq.onsuccess = () => {
    const rows = (getAllReq.result as TRow[]) ?? [];
    const firstRow = rows[0];
    const spec = firstRow !== undefined ? mapRow(firstRow) : undefined;

    db.deleteObjectStore(storeName);
    const newStore = db.createObjectStore(
      storeName,
      spec
        ? { keyPath: spec.keyPath }
        : // Empty store: use hard-coded v3 shape keyed per `storeName`.
          // 行が 1 件も無い場合は mapRow を呼べないため、ストア名から v3 の
          // keyPath を決め打ちで作る。
          {
            keyPath:
              storeName === "my_links"
                ? ["sourceId", "targetId", "linkType"]
                : ["linkText", "sourcePageId", "linkType"],
          },
    );
    const indexSpecs: { name: string; keyPath: string | string[] }[] =
      spec?.indexes ??
      (storeName === "my_links"
        ? [
            { name: "by_source", keyPath: "sourceId" },
            { name: "by_target", keyPath: "targetId" },
            { name: "by_source_type", keyPath: ["sourceId", "linkType"] },
          ]
        : [
            { name: "by_source", keyPath: "sourcePageId" },
            { name: "by_source_type", keyPath: ["sourcePageId", "linkType"] },
          ]);
    for (const idx of indexSpecs) {
      newStore.createIndex(idx.name, idx.keyPath, { unique: false });
    }
    for (const row of rows) {
      const migrated = mapRow(row);
      newStore.put(migrated.value);
    }
  };
}

/** Doc 名は CollaborationManager と一致させる。 */
function loadYDocState(pageId: string): Promise<Uint8Array | null> {
  return new Promise((resolve, reject) => {
    const doc = new Y.Doc();
    const name = YDOC_NAME_PREFIX + pageId;
    const persistence = new IndexeddbPersistence(name, doc);
    let settled = false;
    const finish = (state: Uint8Array | null) => {
      if (settled) return;
      settled = true;
      persistence.destroy();
      doc.destroy();
      resolve(state);
    };
    persistence.on("synced", () => {
      const state = Y.encodeStateAsUpdate(doc);
      finish(state.length > 0 ? state : null);
    });
    persistence.on("error", (err: Error) => {
      if (!settled) {
        settled = true;
        persistence.destroy();
        doc.destroy();
        reject(err);
      }
    });
    setTimeout(() => {
      const state = Y.encodeStateAsUpdate(doc);
      finish(state.length > 0 ? state : null);
    }, 100);
  });
}

async function saveYDocStateToIdb(
  pageId: string,
  state: Uint8Array,
  version: number,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    const name = YDOC_NAME_PREFIX + pageId;
    const persistence = new IndexeddbPersistence(name, doc);
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      persistence.destroy();
      doc.destroy();
      resolve();
    };
    persistence.on("synced", finish);
    persistence.on("error", (err: Error) => {
      if (!settled) {
        settled = true;
        persistence.destroy();
        doc.destroy();
        reject(err);
      }
    });
    setTimeout(finish, 200);
  });
  await setYDocVersion(pageId, version);
}

function getYDocVersionFromStore(pageId: string): Promise<number> {
  return ensureDb().then(
    (db) =>
      new Promise((resolve) => {
        const tx = db.transaction("ydoc_versions", "readonly");
        const req = tx.objectStore("ydoc_versions").get(pageId);
        req.onsuccess = () => resolve((req.result?.version as number) ?? 1);
        req.onerror = () => resolve(1);
      }),
  );
}

function setYDocVersion(pageId: string, version: number): Promise<void> {
  return ensureDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction("ydoc_versions", "readwrite");
        const req = tx.objectStore("ydoc_versions").put({ pageId, version });
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      }),
  );
}

let adapterDb: IDBDatabase | null = null;
let adapterUserId: string | null = null;

/** 投げられた時点では何も削除されておらず、安全に再試行できる。 */
export class ResetDatabasePageIdsReadError extends Error {
  override readonly name = "ResetDatabasePageIdsReadError";
  readonly originalError: Error | undefined;
  constructor(cause: unknown) {
    super(
      "IndexedDBStorageAdapter.resetDatabase: failed to read page IDs; aborting reset to avoid orphaned Y.Doc databases.",
    );
    this.originalError =
      cause instanceof Error
        ? cause
        : cause === undefined || cause === null
          ? undefined
          : new Error(String(cause));
  }
}

/** ユーザーごとの主 DB（`zedi-storage-{userId}`）と、`y-indexeddb` がページごとに作る Y.Doc DB（`zedi-doc-{pageId}`）を管理する。 */
export class IndexedDBStorageAdapter implements StorageAdapter {
  /** 他のメソッドより前に必ず呼ぶ。 */
  async initialize(userId: string): Promise<void> {
    if (adapterDb && adapterUserId === userId) return;
    if (adapterDb) {
      adapterDb.close();
      adapterDb = null;
      adapterUserId = null;
    }
    adapterDb = await openDb(userId);
    adapterUserId = userId;
  }

  async close(): Promise<void> {
    if (adapterDb) {
      adapterDb.close();
      adapterDb = null;
      adapterUserId = null;
    }
  }

  /** pageIds の取得に失敗したら何も削除せず {@link ResetDatabasePageIdsReadError} を投げる。孤児の Y.Doc DB を残さず再試行できるようにするため（#608）。 */
  async resetDatabase(): Promise<void> {
    const userId = adapterUserId;
    if (!userId) throw new Error("IndexedDBStorageAdapter: not initialized.");

    // Collect page IDs first so we can delete per-page Y.Doc DBs after the main DB is gone.
    // 主 DB を消した後でもページごとの Y.Doc DB を削除できるよう、先に pageIds を取得する。
    let pageIds: string[];
    try {
      const db = await ensureDb();
      pageIds = await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction("my_pages", "readonly");
        const req = tx.objectStore("my_pages").getAllKeys();
        req.onsuccess = () => resolve((req.result as string[]) || []);
        req.onerror = () => reject(req.error);
      });
    } catch (cause) {
      // Abort before any deletion — see #608.
      // 削除前に中断することで Y.Doc DB の孤児を防ぐ (#608)。
      throw new ResetDatabasePageIdsReadError(cause);
    }

    await this.close();

    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME_PREFIX + userId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      req.onblocked = () =>
        reject(
          new Error(
            "IndexedDBStorageAdapter: deleteDatabase for main DB is blocked (database is still open in another tab or context).",
          ),
        );
    });

    const results = await Promise.allSettled(
      pageIds.map(
        (pageId) =>
          new Promise<void>((resolve, reject) => {
            const req = indexedDB.deleteDatabase(YDOC_NAME_PREFIX + pageId);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
            req.onblocked = () =>
              reject(
                new Error(
                  `IndexedDBStorageAdapter: deleteDatabase for Y.Doc DB "${YDOC_NAME_PREFIX + pageId}" is blocked (database is still open in another tab or context).`,
                ),
              );
          }),
      ),
    );
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failures.length > 0) {
      throw new AggregateError(
        failures.map((f) => f.reason),
        `Failed to delete ${failures.length}/${pageIds.length} Y.Doc database(s)`,
      );
    }
  }

  // ── メタデータ / Page metadata ──

  /** IndexedDB が保持するのはデフォルトノート配下のページのみ（Issue #823 / #1020）。`noteId: null` の旧行は移行まで除外する。 */
  async getAllPages(): Promise<PageMetadata[]> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_pages", "readonly");
      const req = tx.objectStore("my_pages").getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredPage[]) || [];
        const list = rows
          .filter((r): r is StoredPage & { noteId: string } => !r.isDeleted && hasNoteId(r))
          .map(storedToPage);
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** 冪等。`by_note` index は noteId が null / 欠落の行を含まない（IndexedDB 仕様）ため、`store.count()` と `index.count()` が一致すれば旧行は無く、全行カーソル走査を省ける（Issue #1020）。 */
  async reassignNullNotePages(noteId: string): Promise<void> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_pages", "readwrite");
      const store = tx.objectStore("my_pages");

      const totalReq = store.count();
      const indexedReq = store.index("by_note").count();
      let total = -1;
      let indexed = -1;

      const maybeScan = () => {
        if (total < 0 || indexed < 0) return;
        // すべての行が by_note index に載っている = レガシー行なし。
        // Every row is present in the index — nothing to migrate.
        if (total === indexed) return;
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const row = cursor.value as StoredPage;
          if (!hasNoteId(row)) {
            cursor.update({ ...row, noteId });
          }
          cursor.continue();
        };
      };

      totalReq.onsuccess = () => {
        total = totalReq.result;
        maybeScan();
      };
      indexedReq.onsuccess = () => {
        indexed = indexedReq.result;
        maybeScan();
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async getPage(pageId: string): Promise<PageMetadata | null> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_pages", "readonly");
      const req = tx.objectStore("my_pages").get(pageId);
      req.onsuccess = () => {
        const row = req.result as StoredPage | undefined;
        resolve(row && !row.isDeleted && hasNoteId(row) ? storedToPage(row) : null);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async upsertPage(page: PageMetadata): Promise<void> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_pages", "readwrite");
      const req = tx.objectStore("my_pages").put(pageToStored(page));
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async deletePage(pageId: string): Promise<void> {
    const page = await this.getPage(pageId);
    if (!page) return;
    await this.upsertPage({ ...page, isDeleted: true, updatedAt: Date.now() });
  }

  // ── Y.Doc ──

  async getYDocState(pageId: string): Promise<Uint8Array | null> {
    return loadYDocState(pageId);
  }

  async saveYDocState(pageId: string, state: Uint8Array, version: number): Promise<void> {
    await saveYDocStateToIdb(pageId, state, version);
  }

  async getYDocVersion(pageId: string): Promise<number> {
    return getYDocVersionFromStore(pageId);
  }

  // ── リンク / Links ──

  async getLinks(pageId: string, linkType?: LinkType): Promise<Link[]> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_links", "readonly");
      const store = tx.objectStore("my_links");
      const index =
        linkType !== undefined ? store.index("by_source_type") : store.index("by_source");
      const req = linkType !== undefined ? index.getAll([pageId, linkType]) : index.getAll(pageId);
      req.onsuccess = () => {
        const rows = (req.result as StoredLink[]) || [];
        resolve(
          rows.map((r) => ({
            sourceId: r.sourceId,
            targetId: r.targetId,
            linkType: r.linkType,
            createdAt: r.createdAt,
          })),
        );
      };
      req.onerror = () => reject(req.error);
    });
  }

  async getBacklinks(pageId: string, linkType?: LinkType): Promise<Link[]> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_links", "readonly");
      const index = tx.objectStore("my_links").index("by_target");
      const req = index.getAll(pageId);
      req.onsuccess = () => {
        const rows = (req.result as StoredLink[]) || [];
        const filtered =
          linkType !== undefined ? rows.filter((r) => r.linkType === linkType) : rows;
        resolve(
          filtered.map((r) => ({
            sourceId: r.sourceId,
            targetId: r.targetId,
            linkType: r.linkType,
            createdAt: r.createdAt,
          })),
        );
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** 他種別のエッジには触れない（タグ同期が wiki のエッジを消さないように。issue #725）。 */
  async saveLinks(sourcePageId: string, links: Link[], linkType: LinkType): Promise<void> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_links", "readwrite");
      const store = tx.objectStore("my_links");
      const index = store.index("by_source_type");
      const getAllReq = index.getAll([sourcePageId, linkType]);
      getAllReq.onsuccess = () => {
        const existing = getAllReq.result as StoredLink[];
        existing.forEach((r) => store.delete([r.sourceId, r.targetId, r.linkType]));
        const now = Date.now();
        links.forEach((l) => {
          store.put({
            sourceId: l.sourceId,
            targetId: l.targetId,
            linkType,
            createdAt: l.createdAt ?? now,
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      getAllReq.onerror = () => reject(getAllReq.error);
    });
  }

  async getGhostLinks(pageId: string, linkType?: LinkType): Promise<GhostLink[]> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_ghost_links", "readonly");
      const store = tx.objectStore("my_ghost_links");
      const index =
        linkType !== undefined ? store.index("by_source_type") : store.index("by_source");
      const req = linkType !== undefined ? index.getAll([pageId, linkType]) : index.getAll(pageId);
      req.onsuccess = () => {
        const rows = (req.result as StoredGhostLink[]) || [];
        resolve(
          rows.map((r) => ({
            linkText: r.linkText,
            sourcePageId: r.sourcePageId,
            linkType: r.linkType,
            createdAt: r.createdAt,
            originalTargetPageId: r.originalTargetPageId ?? null,
            originalNoteId: r.originalNoteId ?? null,
          })),
        );
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** 他種別のゴーストは残す（tag と wiki のゴーストが共存できるように。issue #725）。 */
  async saveGhostLinks(
    sourcePageId: string,
    ghostLinks: GhostLink[],
    linkType: LinkType,
  ): Promise<void> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("my_ghost_links", "readwrite");
      const store = tx.objectStore("my_ghost_links");
      const index = store.index("by_source_type");
      const getAllReq = index.getAll([sourcePageId, linkType]);
      getAllReq.onsuccess = () => {
        const existing = getAllReq.result as StoredGhostLink[];
        existing.forEach((r) => store.delete([r.linkText, r.sourcePageId, r.linkType]));
        const now = Date.now();
        ghostLinks.forEach((g) => {
          store.put({
            linkText: g.linkText,
            sourcePageId: g.sourcePageId,
            linkType,
            createdAt: g.createdAt ?? now,
            originalTargetPageId: g.originalTargetPageId ?? null,
            originalNoteId: g.originalNoteId ?? null,
          });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      getAllReq.onerror = () => reject(getAllReq.error);
    });
  }

  // ── 検索 / Search ──

  /** 1 ページにつき最大 1 件、200 文字までのスニペットを返す。 */
  async searchPages(query: string): Promise<SearchResult[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["search_index", "my_pages"], "readonly");
      const searchStore = tx.objectStore("search_index");
      const pagesStore = tx.objectStore("my_pages");
      const req = searchStore.getAll();
      req.onsuccess = () => {
        const entries = (req.result as Array<{ pageId: string; text: string }>) || [];
        const matching = entries.filter((e) => e.text && e.text.toLowerCase().includes(q));
        if (matching.length === 0) {
          resolve([]);
          return;
        }
        const results: SearchResult[] = new Array(matching.length);
        let done = 0;
        matching.forEach((entry, i) => {
          const r = pagesStore.get(entry.pageId);
          r.onsuccess = () => {
            results[i] = {
              pageId: entry.pageId,
              title: (r.result as StoredPage)?.title ?? null,
              snippet: entry.text.slice(0, 200),
            };
            done++;
            if (done === matching.length) resolve(results);
          };
          r.onerror = () => {
            results[i] = { pageId: entry.pageId, title: null, snippet: entry.text.slice(0, 200) };
            done++;
            if (done === matching.length) resolve(results);
          };
        });
      };
      req.onerror = () => reject(req.error);
    });
  }

  async updateSearchIndex(pageId: string, text: string): Promise<void> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("search_index", "readwrite");
      const req = tx.objectStore("search_index").put({ pageId, text: text || "" });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  // ── 同期メタデータ / Sync metadata ──

  /** epoch ms。未同期なら 0。 */
  async getLastSyncTime(): Promise<number> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("meta", "readonly");
      const req = tx.objectStore("meta").get("lastSyncTime");
      req.onsuccess = () => resolve((req.result as MetaRow | undefined)?.value ?? 0);
      req.onerror = () => reject(req.error);
    });
  }

  async setLastSyncTime(time: number): Promise<void> {
    const db = await ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("meta", "readwrite");
      const req = tx.objectStore("meta").put({ key: "lastSyncTime", value: time });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}
