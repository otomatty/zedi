-- ページを消した id の記録。ページごとの Durable Object には本文が残るため、同じ id でページを作り直せると前の本文が読めてしまう。作成側がこの表にある id を拒む。Mirrors src/worker/db/schema.ts (the trigger exists only here).
CREATE TABLE deleted_page_ids (
  id TEXT PRIMARY KEY NOT NULL,
  deleted_at INTEGER NOT NULL
);

-- ノートの cascade 削除でも動く。
CREATE TRIGGER pages_record_deleted AFTER DELETE ON pages BEGIN
  INSERT OR IGNORE INTO deleted_page_ids (id, deleted_at) VALUES (old.id, unixepoch() * 1000);
END;
