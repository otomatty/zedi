export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface UserPresence {
  userId: string;
  userName: string;
  userColor: string;
  cursor: {
    anchor: number;
    head: number;
  } | null;
  selection: {
    from: number;
    to: number;
  } | null;
  status: "active" | "idle" | "away";
  lastActivity: number;
}

export interface CollaborationState {
  status: ConnectionStatus;
  isSynced: boolean;
  onlineUsers: UserPresence[];
  pendingChanges: number;
}

export interface UseCollaborationOptions {
  pageId: string;
  enabled?: boolean;
}

export interface UseCollaborationReturn extends CollaborationState {
  ydoc: import("yjs").Doc | undefined;
  xmlFragment: import("yjs").XmlFragment | undefined;
  awareness: import("y-protocols/awareness").Awareness | undefined;
  collaborationUser: { name: string; color: string } | undefined;
  updateCursor: (anchor: number, head: number) => void;
  updateSelection: (from: number, to: number) => void;
  reconnect: () => void;
}

export const USER_COLORS = [
  "#f87171", // red-400
  "#fb923c", // orange-400
  "#fbbf24", // amber-400
  "#a3e635", // lime-400
  "#34d399", // emerald-400
  "#22d3ee", // cyan-400
  "#60a5fa", // blue-400
  "#a78bfa", // violet-400
  "#f472b6", // pink-400
  "#818cf8", // indigo-400
] as const;

export function getUserColor(userId?: string): string {
  if (!userId) {
    return USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
  }
  // ユーザーIDのハッシュから色を決定（同じユーザーは常に同じ色）
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash << 5) - hash + userId.charCodeAt(i);
    hash |= 0;
  }
  return USER_COLORS[Math.abs(hash) % USER_COLORS.length];
}
