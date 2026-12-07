import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { ChatMessage, ChatTreeState, Conversation } from "@/types/aiChat";
import { migrateConversation, flatMessagesToTree } from "@/lib/conversationMigration";
import { emptyTree } from "@/lib/aiChat/aiChatEmptyTree";

type UseAIChatTreeLoadersParams = {
  setTree: Dispatch<SetStateAction<ChatTreeState>>;
  setError: (value: string | null) => void;
};

export function useAIChatTreeLoaders({ setTree, setError }: UseAIChatTreeLoadersParams) {
  const clearMessages = useCallback(() => {
    setTree(emptyTree);
    setError(null);
  }, [setTree, setError]);

  const loadMessages = useCallback(
    (msgs: ChatMessage[]) => {
      setTree(flatMessagesToTree(msgs));
    },
    [setTree],
  );

  const loadConversation = useCallback(
    (conversation: Conversation) => {
      const migrated = migrateConversation(conversation);
      setTree({
        messageMap: migrated.messageMap ?? {},
        rootMessageId: migrated.rootMessageId ?? null,
        activeLeafId: migrated.activeLeafId ?? null,
      });
    },
    [setTree],
  );

  return { clearMessages, loadMessages, loadConversation };
}
