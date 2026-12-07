import type {
  ChatMessage,
  ChatTreeState,
  Conversation,
  MessageMap,
  TreeChatMessage,
} from "../types/aiChat";

function toTreeMessage(message: ChatMessage, parentId: string | null): TreeChatMessage {
  return { ...message, parentId };
}

export function flatMessagesToTree(messages: ChatMessage[]): ChatTreeState {
  const conv = migrateConversation({
    id: "migration",
    title: "",
    messages,
    createdAt: 0,
    updatedAt: 0,
  });
  return {
    messageMap: conv.messageMap ?? {},
    rootMessageId: conv.rootMessageId ?? null,
    activeLeafId: conv.activeLeafId ?? null,
  };
}

/** `messageMap` が既にあれば何もしない(冪等)。 */
export function migrateConversation(conversation: Conversation): Conversation {
  if (conversation.messageMap !== undefined) {
    return conversation;
  }

  const flat = conversation.messages ?? [];
  if (flat.length === 0) {
    const { messages: _removed, ...rest } = conversation;
    return {
      ...rest,
      messageMap: {},
      rootMessageId: null,
      activeLeafId: null,
    };
  }

  const messageMap: MessageMap = {};
  for (let i = 0; i < flat.length; i += 1) {
    const parentId = i === 0 ? null : flat[i - 1].id;
    const node = toTreeMessage(flat[i], parentId);
    messageMap[node.id] = node;
  }

  const { messages: _removed, ...rest } = conversation;
  return {
    ...rest,
    messageMap,
    rootMessageId: flat[0].id,
    activeLeafId: flat[flat.length - 1].id,
  };
}
