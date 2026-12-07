import { useMemo } from "react";
import { useAIChatContext } from "@/contexts/AIChatContext";
import { useAIChat } from "@/hooks/aiChat/useAIChat";
import { useAIChatActions } from "@/hooks/aiChat/useAIChatActions";
import { useAIChatConversations } from "@/hooks/aiChat/useAIChatConversations";
import { useAIChatPanelContentHandlers } from "@/hooks/aiChat/useAIChatPanelContentHandlers";
import { useAIChatPanelContentLifecycle } from "@/hooks/aiChat/useAIChatPanelContentLifecycle";
import { usePagesSummary } from "@/hooks/pages/usePageQueries";

type UseAIChatPanelContentLogicParams = {
  activeConversationId: string | null;
  setActiveConversation: (id: string | null) => void;
  contextEnabled: boolean;
};

export function useAIChatPanelContentLogic({
  activeConversationId,
  setActiveConversation,
  contextEnabled,
}: UseAIChatPanelContentLogicParams) {
  const { pageContext } = useAIChatContext();
  const { data: pages = [] } = usePagesSummary();
  const {
    createConversation,
    updateConversation,
    deleteConversation,
    getConversation,
    getConversationsForPage,
  } = useAIChatConversations();

  const pageConversations = getConversationsForPage(pageContext?.pageId, pageContext?.type);
  const existingPageTitles = useMemo(
    () =>
      pages
        .filter((page) => !page.isDeleted && page.title.trim().length > 0)
        .map((page) => page.title.trim()),
    [pages],
  );

  const { handleExecuteAction } = useAIChatActions({ pageContext });

  const {
    messages,
    messageMap,
    rootMessageId,
    activeLeafId,
    sendMessage,
    stopStreaming,
    clearMessages,
    loadConversation,
    editAndResend,
    switchBranch,
    navigateToNode,
    setBranchPoint,
    deleteBranch,
    prepareBranchFromUserMessage,
    isStreaming,
  } = useAIChat({
    pageContext,
    contextEnabled,
    existingPageTitles,
    availablePages: pages,
  });

  const activeConversation = activeConversationId
    ? getConversation(activeConversationId)
    : undefined;

  useAIChatPanelContentLifecycle({
    pageContext,
    setActiveConversation,
    clearMessages,
    activeConversationId,
    activeConversation,
    loadConversation,
    messages,
    updateConversation,
    messageMap,
    rootMessageId,
    activeLeafId,
  });

  const handlers = useAIChatPanelContentHandlers({
    activeConversationId,
    setActiveConversation,
    pageContext,
    createConversation,
    sendMessage,
    deleteConversation,
    clearMessages,
    editAndResend,
    navigateToNode,
    setBranchPoint,
    prepareBranchFromUserMessage,
    messageMap,
    deleteBranch,
  });

  return {
    pageConversations,
    handleExecuteAction,
    messages,
    messageMap,
    rootMessageId,
    activeLeafId,
    stopStreaming,
    switchBranch,
    isStreaming,
    ...handlers,
  };
}
