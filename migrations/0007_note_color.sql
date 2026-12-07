-- Note color chosen by the owner (1..4, validated by the API); NULL keeps the color derived from the note id. Mirrors src/worker/db/schema.ts.
ALTER TABLE notes ADD COLUMN color INTEGER;
