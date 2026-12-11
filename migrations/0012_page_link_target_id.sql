PRAGMA defer_foreign_keys = ON;

CREATE TABLE page_links_new (
  source_page_id TEXT NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
  note_id TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
  target_key TEXT NOT NULL,
  target_title TEXT NOT NULL,
  target_id TEXT
);

-- つながりの表示は rowid で文書順を復元する。
INSERT INTO page_links_new (source_page_id, note_id, target_key, target_title)
SELECT source_page_id, note_id, target_key, target_title FROM page_links ORDER BY rowid;

DROP TABLE page_links;
ALTER TABLE page_links_new RENAME TO page_links;
CREATE INDEX page_links_note_target ON page_links (note_id, target_key);
CREATE INDEX page_links_note_target_id ON page_links (note_id, target_id);
CREATE INDEX page_links_source ON page_links (source_page_id);
