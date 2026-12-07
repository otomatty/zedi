-- ノートに入れた画像の記録。本体は R2 の `images/<id>`。行はノートの削除で消え、R2 の物の掃除は未対応。Mirrors src/worker/db/schema.ts.
CREATE TABLE images (
  id TEXT PRIMARY KEY NOT NULL,
  note_id TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX images_note ON images (note_id);
