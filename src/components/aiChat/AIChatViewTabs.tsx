import { useTranslation } from "react-i18next";
import { MessageSquare, GitBranch } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@zedi/ui";

export type AIChatViewTab = "chat" | "branch";

interface AIChatViewTabsProps {
  activeTab: AIChatViewTab;
  onTabChange: (tab: AIChatViewTab) => void;
}

export function AIChatViewTabs({ activeTab, onTabChange }: AIChatViewTabsProps) {
  const { t } = useTranslation();

  return (
    <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as AIChatViewTab)}>
      <TabsList className="h-8 rounded-lg p-0.5">
        <TabsTrigger
          value="chat"
          className="flex h-7 items-center gap-1.5 px-3 text-xs data-[state=active]:shadow-sm"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {t("aiChat.viewTabs.chat")}
        </TabsTrigger>
        <TabsTrigger
          value="branch"
          className="flex h-7 items-center gap-1.5 px-3 text-xs data-[state=active]:shadow-sm"
        >
          <GitBranch className="h-3.5 w-3.5" />
          {t("aiChat.viewTabs.branch")}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
