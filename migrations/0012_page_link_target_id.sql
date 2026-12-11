ALTER TABLE page_links ADD COLUMN target_id TEXT;
CREATE INDEX page_links_note_target_id ON page_links (note_id, target_id);
