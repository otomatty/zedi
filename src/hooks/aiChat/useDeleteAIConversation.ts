import { useCallback } from "react";
import { useAIChatConversations } from "@/hooks/aiChat/useAIChatConversations";
import { useAIChatStore } from "@/stores/aiChatStore";

export function useDeleteAIConversation() {
  const { deleteConversation } = useAIChatConversations();
  const setActiveConversation = useAIChatStore((s) => s.setActiveConversation);

  return useCallback(
    (id: string) => {
      deleteConversation(id);
      if (useAIChatStore.getState().activeConversationId === id) {
        setActiveConversation(null);
      }
    },
    [deleteConversation, setActiveConversation],
  );
}
