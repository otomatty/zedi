import type { ChatMessage, MessageMap, TreeChatMessage } from "../types/aiChat";

export type { MessageMap };

export function stripToChatMessage(m: TreeChatMessage): ChatMessage {
  const { parentId: _p, ...rest } = m;
  return rest;
}

export function patchMessageInTree(
  map: MessageMap,
  messageId: string,
  patch: Partial<TreeChatMessage>,
): MessageMap {
  const node = map[messageId];
  if (!node) return map;
  return { ...map, [messageId]: { ...node, ...patch } };
}

export function getActivePath(map: MessageMap, activeLeafId: string | null): TreeChatMessage[] {
  if (activeLeafId == null || Object.keys(map).length === 0) {
    return [];
  }
  const path: TreeChatMessage[] = [];
  let current: string | null = activeLeafId;
  const guard = new Set<string>();
  while (current != null) {
    if (guard.has(current)) {
      return [];
    }
    guard.add(current);
    const node: TreeChatMessage | undefined = map[current];
    if (!node) {
      return [];
    }
    path.push(node);
    current = node.parentId;
  }
  path.reverse();
  return path;
}

export function getChildren(map: MessageMap, parentId: string | null): TreeChatMessage[] {
  return Object.values(map)
    .filter((m) => m.parentId === parentId)
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function getSiblings(
  map: MessageMap,
  messageId: string,
): { siblings: TreeChatMessage[]; index: number } {
  const node = map[messageId];
  if (!node) {
    return { siblings: [], index: -1 };
  }
  const siblings = getChildren(map, node.parentId);
  const index = siblings.findIndex((s) => s.id === messageId);
  return { siblings, index };
}

/** 分岐では timestamp が最大の子を選んで末端まで辿る。 */
export function findLeaf(map: MessageMap, startId: string): string {
  const children = getChildren(map, startId);
  if (children.length === 0) {
    return startId;
  }
  const latest = children.reduce((a, b) => (a.timestamp >= b.timestamp ? a : b));
  return findLeaf(map, latest.id);
}

export function switchToSibling(
  map: MessageMap,
  messageId: string,
  direction: "prev" | "next",
): string {
  const { siblings, index } = getSiblings(map, messageId);
  if (siblings.length === 0 || index < 0) {
    return messageId;
  }
  const len = siblings.length;
  const delta = direction === "next" ? 1 : -1;
  const nextIndex = (index + delta + len) % len;
  const target = siblings[nextIndex];
  return findLeaf(map, target.id);
}

export function collectSubtreeIds(map: MessageMap, nodeId: string): Set<string> {
  const ids = new Set<string>();
  function dfs(id: string): void {
    if (!map[id]) return;
    ids.add(id);
    for (const c of getChildren(map, id)) {
      dfs(c.id);
    }
  }
  dfs(nodeId);
  return ids;
}

export interface DeleteSubtreeResult {
  messageMap: MessageMap;
  rootMessageId: string | null;
  activeLeafId: string | null;
}

/**
 * 会話ルートは削除不可(`nodeId` が無い、またはルートなら `null`)。
 * アクティブリーフが消えたら親の残りの兄弟、なければ親へフォールバックする。
 */
export function deleteSubtree(
  map: MessageMap,
  rootMessageId: string | null,
  activeLeafId: string | null,
  nodeId: string,
): DeleteSubtreeResult | null {
  if (!map[nodeId]) {
    return null;
  }
  if (rootMessageId !== null && nodeId === rootMessageId) {
    return null;
  }

  const toRemove = collectSubtreeIds(map, nodeId);

  const nextMap: MessageMap = {};
  for (const [id, m] of Object.entries(map)) {
    if (!toRemove.has(id)) {
      nextMap[id] = m;
    }
  }

  let nextRoot = rootMessageId;
  if (rootMessageId !== null && toRemove.has(rootMessageId)) {
    nextRoot = null;
  }

  let nextActive = activeLeafId;
  if (activeLeafId != null && !toRemove.has(activeLeafId)) {
    nextActive = nextMap[activeLeafId] ? activeLeafId : null;
  } else if (activeLeafId != null && toRemove.has(activeLeafId)) {
    const deleted = map[nodeId];
    const parentId = deleted.parentId;
    if (parentId == null) {
      nextActive = null;
    } else {
      const remaining = getChildren(nextMap, parentId);
      if (remaining.length > 0) {
        nextActive = findLeaf(nextMap, remaining[0].id);
      } else {
        nextActive = findLeaf(nextMap, parentId);
      }
    }
  }

  if (nextActive != null && !nextMap[nextActive]) {
    nextActive = nextRoot != null ? findLeaf(nextMap, nextRoot) : null;
  }

  return { messageMap: nextMap, rootMessageId: nextRoot, activeLeafId: nextActive };
}

export function addMessageToTree(map: MessageMap, message: TreeChatMessage): MessageMap {
  return { ...map, [message.id]: message };
}

export function buildApiMessages(
  map: MessageMap,
  activeLeafId: string | null,
): Array<{ role: "user" | "assistant"; content: string }> {
  const path = getActivePath(map, activeLeafId);
  return path
    .filter((m): m is TreeChatMessage & { role: "user" | "assistant" } => m.role !== "system")
    .map((m) => ({ role: m.role, content: m.content }));
}
