import { useState, useCallback, useEffect, createContext, useContext, type ReactNode } from "react";
import type { Conversation, PageContextSnapshot } from "@/types/aiChat";
import { migrateConversation } from "@/lib/conversationMigration";
import { generateConversationTitleFromTree } from "@/lib/aiChat/aiChatConversationTitle";

const LOCAL_STORAGE_KEY = "zedi-ai-conversations";
const MAX_CONVERSATIONS = 50;

function loadConversationsFromStorage(): Conversation[] {
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as Conversation[];
    return parsed.map((c) => migrateConversation(c));
  } catch {
    return [];
  }
}

function saveConversationsToStorage(conversations: Conversation[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(conversations));
  } catch (e) {
    console.warn("Failed to save conversations to localStorage:", e);
  }
}

export type ConversationTreeUpdate = Pick<
  Conversation,
  "messageMap" | "rootMessageId" | "activeLeafId"
>;

export type AIChatConversationsContextValue = {
  // 新しい順。
  conversations: Conversation[];
  createConversation: (pageContext?: PageContextSnapshot) => Conversation;
  updateConversation: (id: string, tree: ConversationTreeUpdate) => void;
  deleteConversation: (id: string) => void;
  getConversation: (id: string) => Conversation | undefined;
  getConversationsForPage: (pageId: string | undefined, contextType?: string) => Conversation[];
};

const AIChatConversationsContext = createContext<AIChatConversationsContextValue | null>(null);

function useAIChatConversationsState(): AIChatConversationsContextValue {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadConversationsFromStorage(),
  );

  useEffect(() => {
    saveConversationsToStorage(conversations);
  }, [conversations]);

  const createConversation = useCallback((pageContext?: PageContextSnapshot): Conversation => {
    const newConv: Conversation = {
      id: crypto.randomUUID(),
      title: "",
      messageMap: {},
      rootMessageId: null,
      activeLeafId: null,
      pageContext,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    setConversations((prev) => {
      const updated = [newConv, ...prev];
      if (updated.length > MAX_CONVERSATIONS) {
        return updated.slice(0, MAX_CONVERSATIONS);
      }
      return updated;
    });

    return newConv;
  }, []);

  const updateConversation = useCallback((id: string, tree: ConversationTreeUpdate) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              messageMap: tree.messageMap,
              rootMessageId: tree.rootMessageId,
              activeLeafId: tree.activeLeafId,
              messages: undefined,
              title:
                c.title ||
                generateConversationTitleFromTree(tree.messageMap ?? {}, tree.activeLeafId ?? null),
              updatedAt: Date.now(),
            }
          : c,
      ),
    );
  }, []);

  const deleteConversation = useCallback((id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const getConversation = useCallback(
    (id: string): Conversation | undefined => {
      return conversations.find((c) => c.id === id);
    },
    [conversations],
  );

  const getConversationsForPage = useCallback(
    (pageId: string | undefined, contextType?: string): Conversation[] => {
      if (pageId) {
        return conversations.filter((c) => c.pageContext?.pageId === pageId);
      }
      if (contextType) {
        return conversations.filter(
          (c) => c.pageContext?.type === contextType && !c.pageContext?.pageId,
        );
      }
      return conversations.filter((c) => !c.pageContext);
    },
    [conversations],
  );

  return {
    conversations,
    createConversation,
    updateConversation,
    deleteConversation,
    getConversation,
    getConversationsForPage,
  };
}

export function AIChatConversationsProvider({ children }: { children: ReactNode }) {
  const value = useAIChatConversationsState();
  return (
    <AIChatConversationsContext.Provider value={value}>
      {children}
    </AIChatConversationsContext.Provider>
  );
}

export function useAIChatConversations(): AIChatConversationsContextValue {
  const ctx = useContext(AIChatConversationsContext);
  if (!ctx) {
    throw new Error("useAIChatConversations must be used within AIChatConversationsProvider");
  }
  return ctx;
}
