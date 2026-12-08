-- 「AI と書く」の 1 日あたりの利用回数。day は日本時間の日付(YYYY-MM-DD)。Mirrors src/worker/db/schema.ts.
CREATE TABLE ai_usage (
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
