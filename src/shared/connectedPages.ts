import type { ConnectionsResponse } from "./types";

export const AI_CONNECTED_PAGES_MAX = 5;

/** サーバーが根拠にするページと、クライアントが「つながる N ページ」と数えるページを揃える。 */
export function connectedPageIds(connections: ConnectionsResponse, currentId: string): string[] {
  const ids = [
    ...connections.outgoing.map((link) => link.pageId),
    ...connections.groups.map((group) => group.bridge.pageId),
    ...connections.backlinks.map((page) => page.id),
  ].filter((id): id is string => id !== null && id !== currentId);
  return [...new Set(ids)].slice(0, AI_CONNECTED_PAGES_MAX);
}
