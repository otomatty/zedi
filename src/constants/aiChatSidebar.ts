export const AI_CHAT_BASE_PATH = "/ai";

export const AI_CHAT_HISTORY_PATH = `${AI_CHAT_BASE_PATH}/history`;

export function aiChatConversationPath(conversationId: string): string {
  return `${AI_CHAT_BASE_PATH}/${conversationId}`;
}

/** `/ai` から遷移する初回メッセージ用の sessionStorage キー（Strict Mode・タイミング対策）。 */
export function aiChatInitialPayloadStorageKey(conversationId: string): string {
  return `zedi-ai-initial-payload-${conversationId}`;
}

/** ランディング初回送信済みの sessionStorage キー（Strict Mode の二重送信防止）。 */
export function aiChatInitialExecutedStorageKey(conversationId: string): string {
  return `zedi-ai-initial-executed-${conversationId}`;
}
