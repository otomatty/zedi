import type { NoteRole } from "../../shared/types";

/** ミリ秒。 */
export const REAUTHORIZE_INTERVAL_MS = 30_000;

interface RoomConnection {
  id: string;
  userId: string | null;
  readOnly: boolean;
}

interface ReauthorizationPlan {
  close: string[];
  setReadOnly: { id: string; readOnly: boolean }[];
}

export function planReauthorization(
  connections: readonly RoomConnection[],
  roles: ReadonlyMap<string, NoteRole>,
): ReauthorizationPlan {
  const plan: ReauthorizationPlan = { close: [], setReadOnly: [] };
  for (const { id, userId, readOnly } of connections) {
    const role = userId === null ? undefined : roles.get(userId);
    if (!role) {
      plan.close.push(id);
    } else {
      const nextReadOnly = role === "viewer";
      if (readOnly !== nextReadOnly) plan.setReadOnly.push({ id, readOnly: nextReadOnly });
    }
  }
  return plan;
}
