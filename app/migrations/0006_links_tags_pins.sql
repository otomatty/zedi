-- Page cards and the same-note link and tag indexes. Mirrors src/worker/db/schema.ts.
ALTER TABLE pages ADD COLUMN title_key TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN pinned_at INTEGER;
ALTER TABLE pages ADD COLUMN thumbnail_url TEXT;
UPDATE pages SET title_key = lower(trim(title));
CREATE INDEX pages_note_title_key ON pages (note_id, title_key);

CREATE TABLE page_links (
  source_page_id TEXT NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
  note_id TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
  target_key TEXT NOT NULL,
  target_title TEXT NOT NULL,
  PRIMARY KEY (source_page_id, target_key)
);
CREATE INDEX page_links_note_target ON page_links (note_id, target_key);

CREATE TABLE page_tags (
  page_id TEXT NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
  note_id TEXT NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
  tag_key TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (page_id, tag_key)
);
CREATE INDEX page_tags_note_tag ON page_tags (note_id, tag_key);
