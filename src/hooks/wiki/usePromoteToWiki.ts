import { useState, useCallback } from "react";
import { serializeChatMessagesForPageGeneration } from "@/lib/aiChat/aiChatActionHelpers";
import type { ChatMessage } from "@/types/aiChat";

export function usePromoteToWiki(messages: ChatMessage[]) {
  const [open, setOpen] = useState(false);
  const [conversationText, setConversationText] = useState("");

  const handlePromote = useCallback(
    (_messageContent: string) => {
      setConversationText(serializeChatMessagesForPageGeneration(messages));
      setOpen(true);
    },
    [messages],
  );

  const close = useCallback(() => setOpen(false), []);

  return { open, conversationText, handlePromote, close };
}
