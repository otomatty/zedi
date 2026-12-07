import dagre from "@dagrejs/dagre";
import type { Node, Edge } from "@xyflow/react";
import type { MessageMap, TreeChatMessage } from "../types/aiChat";
import { getActivePath, getChildren } from "./messageTree";

const PREVIEW_MAX_LEN = 40;

/** dagre レイアウト用の固定ノードサイズ(px)。 */
const NODE_WIDTH = 180;
const NODE_HEIGHT = 48;

export type BranchNodeData = {
  role: "user" | "assistant";
  contentPreview: string;
  isOnActivePath: boolean;
  isActiveLeaf: boolean;
  isRoot?: boolean;
  onGoToBranch?: () => void;
  onBranchFrom?: () => void;
  onRequestDelete?: () => void;
};

export type BranchNode = Node<BranchNodeData, "branchNode">;

/** system メッセージは除外する。`rootMessageId` が null なら空を返す。 */
export function buildFlowGraph(
  map: MessageMap,
  rootMessageId: string | null,
  activeLeafId: string | null,
): { nodes: BranchNode[]; edges: Edge[] } {
  if (!rootMessageId || Object.keys(map).length === 0) {
    return { nodes: [], edges: [] };
  }

  const activePathIds = new Set(getActivePath(map, activeLeafId).map((m) => m.id));

  const collectFromRoot = (id: string): TreeChatMessage[] => {
    const node = map[id];
    if (!node || (node.role !== "user" && node.role !== "assistant")) {
      return [];
    }
    const children = getChildren(map, id);
    const childNodes = children.flatMap((c) => collectFromRoot(c.id));
    return [node, ...childNodes];
  };

  const messages = collectFromRoot(rootMessageId);
  if (messages.length === 0) {
    return { nodes: [], edges: [] };
  }

  const edges: Edge[] = [];
  messages.forEach((m) => {
    if (m.parentId != null && map[m.parentId]) {
      edges.push({ id: `${m.parentId}-${m.id}`, source: m.parentId, target: m.id });
    }
  });

  const dagreGraph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ rankdir: "TB", ranksep: 24, nodesep: 16 });

  messages.forEach((m) => {
    dagreGraph.setNode(m.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  });
  edges.forEach((e) => {
    dagreGraph.setEdge(e.source, e.target);
  });

  dagre.layout(dagreGraph);

  const contentPreview = (text: string): string => {
    const trimmed = text.replace(/\s+/g, " ").trim();
    return trimmed.length <= PREVIEW_MAX_LEN ? trimmed : `${trimmed.slice(0, PREVIEW_MAX_LEN)}…`;
  };

  const nodes: BranchNode[] = messages.map((m) => {
    const pos = dagreGraph.node(m.id);
    const isOnActivePath = activePathIds.has(m.id);
    const isActiveLeaf = activeLeafId === m.id;
    // collectFromRoot は system を除外済みなので role は user/assistant に限られる。
    // collectFromRoot already excludes system, so role is narrowed to user/assistant.
    const role: BranchNodeData["role"] = m.role === "user" ? "user" : "assistant";

    return {
      id: m.id,
      type: "branchNode" as const,
      position: {
        x: pos.x - NODE_WIDTH / 2,
        y: pos.y - NODE_HEIGHT / 2,
      },
      data: {
        role,
        contentPreview: contentPreview(m.content),
        isOnActivePath,
        isActiveLeaf,
      },
    };
  });

  return { nodes, edges };
}
