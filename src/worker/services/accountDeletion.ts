export interface SharedNote {
  id: string;
  title: string;
  color: number | null;
  members: number;
  link: boolean;
}

export interface DeletionSummary {
  email: string;
  owned: { notes: number; pages: number };
  shared: SharedNote[];
  memberOf: number;
}

/** 前後の空白を除き、大文字と小文字を区別しない。 */
export const sameEmail = (typed: unknown, actual: string): boolean =>
  typeof typed === "string" && typed.trim().toLowerCase() === actual.trim().toLowerCase();

export async function getDeletionSummary(
  db: D1Database,
  userId: string,
  email: string,
): Promise<DeletionSummary> {
  const [owned, shared, memberOf] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        "SELECT COUNT(*) AS notes, COALESCE(SUM(page_count), 0) AS pages FROM notes WHERE owner_id = ?1",
      )
      .bind(userId),
    db
      .prepare(
        `SELECT n.id, n.title, n.color, n.visibility <> 'private' AS link,
                (SELECT COUNT(*) FROM note_members m WHERE m.note_id = n.id AND m.user_id <> ?1) AS members
         FROM notes n
         WHERE n.owner_id = ?1 AND (
           n.visibility <> 'private' OR
           EXISTS (SELECT 1 FROM note_members m WHERE m.note_id = n.id AND m.user_id <> ?1)
         )
         ORDER BY n.created_at, n.id`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM note_members m JOIN notes n ON n.id = m.note_id
         WHERE m.user_id = ?1 AND n.owner_id <> ?1`,
      )
      .bind(userId),
  ]);
  const counts = (owned?.results[0] ?? {}) as { notes?: number; pages?: number };
  return {
    email,
    owned: { notes: counts.notes ?? 0, pages: counts.pages ?? 0 },
    shared: (shared?.results ?? []).map((row) => ({
      id: row.id as string,
      title: row.title as string,
      color: (row.color as number | null) ?? null,
      members: row.members as number,
      link: row.link === 1,
    })),
    memberOf: ((memberOf?.results[0] ?? {}) as { n?: number }).n ?? 0,
  };
}

/**
 * 1 回の batch(原子的)で、掃除の記録・画像の付け替え・ユーザーの削除を行う。残りはカスケードで消える。
 * 付け替えないと、相手のノートに上げた画像が `ON DELETE CASCADE` で消えて相手が見られなくなる。
 */
export async function deleteAccount(db: D1Database, userId: string, now: number): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO purge_queue (kind, target, created_at)
         SELECT 'room', p.id, ?2 FROM pages p JOIN notes n ON n.id = p.note_id WHERE n.owner_id = ?1`,
      )
      .bind(userId, now),
    db
      .prepare(
        `INSERT OR IGNORE INTO purge_queue (kind, target, created_at)
         SELECT 'image', i.id, ?2 FROM images i JOIN notes n ON n.id = i.note_id WHERE n.owner_id = ?1`,
      )
      .bind(userId, now),
    db
      .prepare(
        `UPDATE images SET uploaded_by = (SELECT n.owner_id FROM notes n WHERE n.id = images.note_id)
         WHERE uploaded_by = ?1 AND note_id IN (SELECT id FROM notes WHERE owner_id <> ?1)`,
      )
      .bind(userId),
    db.prepare("DELETE FROM user WHERE id = ?1").bind(userId),
  ]);
}
