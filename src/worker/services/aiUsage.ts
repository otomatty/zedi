import { jstDay } from "./aiDay";

export const DAILY_LIMIT = 30;

/** 1 文で数えて上限を守る。行が返らなければ上限に達している。 */
export async function reserve(
  db: D1Database,
  userId: string,
  now: number,
): Promise<{ day: string; count: number } | null> {
  const day = jstDay(now);
  const row = await db
    .prepare(
      `INSERT INTO ai_usage (user_id, day, count) VALUES (?1, ?2, 1)
       ON CONFLICT (user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?3
       RETURNING count`,
    )
    .bind(userId, day, DAILY_LIMIT)
    .first<{ count: number }>();
  return row ? { day, count: row.count } : null;
}

/** 日は予約したときのものを渡す(0 時をまたいでも元の日から戻す)。 */
export async function refund(db: D1Database, userId: string, day: string): Promise<void> {
  await db
    .prepare("UPDATE ai_usage SET count = count - 1 WHERE user_id = ?1 AND day = ?2 AND count > 0")
    .bind(userId, day)
    .run();
}

export async function remainingToday(db: D1Database, userId: string, now: number): Promise<number> {
  const row = await db
    .prepare("SELECT count FROM ai_usage WHERE user_id = ?1 AND day = ?2")
    .bind(userId, jstDay(now))
    .first<{ count: number }>();
  return Math.max(0, DAILY_LIMIT - (row?.count ?? 0));
}
