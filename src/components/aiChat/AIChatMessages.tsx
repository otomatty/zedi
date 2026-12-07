import { useEffect, useRef } from "react";
import { cn } from "@zedi/ui";
import type { ChatAction, ChatMessage, MessageMap } from "../../types/aiChat";
import { getSiblings } from "../../lib/messageTree";
import { AIChatMessage } from "./AIChatMessage";
import { AIChatWelcome } from "./AIChatWelcome";

interface AIChatMessagesProps {
  messages: ChatMessage[];
  messageMap: MessageMap;
  onSuggestionClick: (text: string) => void;
  onExecuteAction?: (action: ChatAction) => void;
  onEditMessage?: (messageId: string, newContent: string) => void;
  onInsertToNote?: (markdown: string) => void;
  onPromoteToWiki?: (messageContent: string) => void;
  onSwitchBranch?: (messageId: string, direction: "prev" | "next") => void;
  isStreaming?: boolean;
  className?: string;
}

export function AIChatMessages({
  messages,
  messageMap,
  onSuggestionClick,
  onExecuteAction,
  onEditMessage,
  onInsertToNote,
  onPromoteToWiki,
  onSwitchBranch,
  isStreaming = false,
  className,
}: AIChatMessagesProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // 新しいメッセージが追加されたら自動スクロール
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  /** 外側を flex にし、ドック/フルページのどちらでも高さ制約下で内部スクロールできるようにする。 */
  return (
    <div className={cn("flex h-full min-h-0 flex-1 flex-col overflow-hidden", className)}>
      {messages.length === 0 ? (
        <div className="min-h-0 flex-1 scrollbar-none overflow-y-auto overscroll-contain">
          <AIChatWelcome onSuggestionClick={onSuggestionClick} />
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 scrollbar-none space-y-4 overflow-y-auto overscroll-contain scroll-smooth p-4"
        >
          {messages.map((message) => {
            const { siblings, index } = getSiblings(messageMap, message.id);
            const hasSiblings = siblings.length > 1;
            return (
              <AIChatMessage
                key={message.id}
                message={message}
                onExecuteAction={onExecuteAction}
                onEditMessage={onEditMessage}
                onInsertToNote={onInsertToNote}
                onPromoteToWiki={onPromoteToWiki}
                siblingIndex={hasSiblings ? index : undefined}
                siblingTotal={hasSiblings ? siblings.length : undefined}
                onSwitchBranch={
                  hasSiblings && onSwitchBranch
                    ? (direction) => onSwitchBranch(message.id, direction)
                    : undefined
                }
                isStreaming={isStreaming}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
