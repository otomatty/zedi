import { useAIChatStore } from "../../stores/aiChatStore";
import { AIChatPanelContent } from "./AIChatPanelContent";

export function AIChatPanel() {
  const {
    isOpen,
    activeConversationId,
    setActiveConversation,
    contextEnabled,
    showConversationList,
  } = useAIChatStore();

  if (!isOpen) return null;

  return (
    <AIChatPanelContent
      activeConversationId={activeConversationId}
      setActiveConversation={setActiveConversation}
      contextEnabled={contextEnabled}
      showConversationList={showConversationList}
    />
  );
}
