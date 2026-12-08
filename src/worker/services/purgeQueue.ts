import { getServerByName } from "partyserver";
import type { Env } from "../env";
import type { PageRoom } from "../pageRoom";

export const PURGE_BATCH_SIZE = 50;
export const PURGE_MAX_ATTEMPTS = 10;

interface QueuedRow {
  id: number;
  kind: "room" | "image";
  target: string;
}

async function purgeOne(env: Env, row: QueuedRow): Promise<void> {
  if (row.kind === "image") {
    await env.IMAGES.delete(`images/${row.target}`);
    return;
  }
  const room = await getServerByName(env.PageRoom as DurableObjectNamespace<PageRoom>, row.target);
  await room.purgeStorage();
}

/** 1 件の失敗で残りを止めない。失敗は `attempts` を増やして次の回に回す。 */
export async function runPurgeQueue(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT id, kind, target FROM purge_queue WHERE attempts < ?1 ORDER BY id LIMIT ?2",
  )
    .bind(PURGE_MAX_ATTEMPTS, PURGE_BATCH_SIZE)
    .all<QueuedRow>();
  let failures = 0;
  for (const row of results) {
    try {
      await purgeOne(env, row);
      await env.DB.prepare("DELETE FROM purge_queue WHERE id = ?1").bind(row.id).run();
    } catch {
      failures += 1;
      // 記録の更新に失敗しても、残りの行は続ける。
      try {
        await env.DB.prepare("UPDATE purge_queue SET attempts = attempts + 1 WHERE id = ?1")
          .bind(row.id)
          .run();
      } catch {
        // 次の回に同じ行をもう一度試す。
      }
    }
  }
  // Cron のログに残すため、最後にまとめて投げる(キーは含めない)。
  if (failures > 0) throw new Error(`purge_queue: ${failures} of ${results.length} rows failed`);
}
