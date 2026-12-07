import React from "react";
import { Menu } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger, cn } from "@zedi/ui";

export const PAGE_ACTION_HUB_FAB_SIZE_CLASS = "h-12 w-12";

interface PageActionHubFabProps {
  onOpen: () => void;
  canEdit: boolean;
  isSignedIn: boolean;
}

export const PageActionHubFab: React.FC<PageActionHubFabProps> = ({
  onOpen,
  canEdit,
  isSignedIn,
}) => {
  const { t } = useTranslation();
  if (!canEdit || !isSignedIn) return null;

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            data-testid="page-action-hub-fab"
            aria-label={t("editor.pageActionHub.openAriaLabel")}
            onClick={onOpen}
            variant="ghost"
            className={cn(
              "pointer-events-auto shrink-0 rounded-full p-0",
              PAGE_ACTION_HUB_FAB_SIZE_CLASS,
              "bg-secondary/80 text-secondary-foreground shadow-lg backdrop-blur-sm",
              "border border-transparent",
              "transition-colors duration-150",
              "hover:bg-secondary hover:text-secondary-foreground",
              "[&_svg]:size-5",
            )}
          >
            <Menu />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{t("editor.pageActionHub.openAriaLabel")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
