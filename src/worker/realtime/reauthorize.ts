import type { NoteRole } from "../../shared/types";

/** ミリ秒。 */
export const REAUTHORIZE_INTERVAL_MS = 30_000;

interface RoomConnection {
  id: string;
  userId: string | null;
  sessionId: string | null;
  readOnly: boolean;
}

interface ReauthorizationPlan {
  /** 権限の取り消し(4403)。 */
  close: string[];
  /** サインインの終了(4401)。 */
  endSession: string[];
  setReadOnly: { id: string; readOnly: boolean }[];
}

export function planReauthorization(
  connections: readonly RoomConnection[],
  roles: ReadonlyMap<string, NoteRole>,
  liveSessions: ReadonlySet<string>,
): ReauthorizationPlan {
  const plan: ReauthorizationPlan = { close: [], endSession: [], setReadOnly: [] };
  for (const { id, userId, sessionId, readOnly } of connections) {
    const role = userId === null ? undefined : roles.get(userId);
    // セッション ID のない旧接続は、ユーザー ID のない旧接続と同じく閉じる。
    if (!role || sessionId === null) {
      plan.close.push(id);
    } else if (!liveSessions.has(sessionId)) {
      plan.endSession.push(id);
    } else {
      const nextReadOnly = role === "viewer";
      if (readOnly !== nextReadOnly) plan.setReadOnly.push({ id, readOnly: nextReadOnly });
    }
  }
  return plan;
}
