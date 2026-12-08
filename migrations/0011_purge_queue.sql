-- アカウント削除で行を失ったページの本文(Durable Object の保存領域)と画像(R2)の掃除待ち。Cron が少しずつ消す。Mirrors src/worker/db/schema.ts.
CREATE TABLE purge_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('room', 'image')),
  target TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX purge_queue_kind_target ON purge_queue (kind, target);
