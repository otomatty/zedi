import { useState, useCallback } from "react";
import { MoreHorizontal } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@zedi/ui";
import { cn } from "@zedi/ui";
import { useTranslation } from "react-i18next";
import type { Conversation } from "@/types/aiChat";
import { useDeleteAIConversation } from "@/hooks/aiChat/useDeleteAIConversation";

export interface AIChatConversationListRowProps {
  conversation: Conversation;
  isActive: boolean;
  onOpen: () => void;
  dateLabel: string;
  titleLabel: string;
  borderless?: boolean;
}

export function AIChatConversationListRow({
  conversation,
  isActive,
  onOpen,
  dateLabel,
  titleLabel,
  borderless = false,
}: AIChatConversationListRowProps) {
  const { t } = useTranslation();
  const deleteConversation = useDeleteAIConversation();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirmDelete = useCallback(() => {
    deleteConversation(conversation.id);
    setConfirmOpen(false);
  }, [conversation.id, deleteConversation]);

  const deleteLabel = t("aiChat.history.delete", "Delete");
  const confirmTitle = t("aiChat.history.deleteConfirmTitle", "Delete this conversation?");
  const confirmDescription = t("aiChat.history.deleteConfirmDescription", "This cannot be undone.");

  /** Radix のドロップダウンが閉じてから確認ダイアログを開くため queueMicrotask で遅延する(フォーカス管理の衝突回避)。 */
  const scheduleOpenDeleteConfirm = () => {
    queueMicrotask(() => setConfirmOpen(true));
  };

  return (
    <>
      <div
        className={cn(
          "flex items-stretch gap-1 rounded-md",
          borderless
            ? isActive && "bg-accent/50"
            : cn("border-border border", isActive && "bg-accent/50 border-border"),
        )}
      >
        <button
          type="button"
          className="hover:bg-muted/50 flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left text-sm transition-colors"
          onClick={onOpen}
        >
          <span className="w-full truncate font-medium">{titleLabel}</span>
          <span className="text-muted-foreground w-full truncate text-xs">{dateLabel}</span>
        </button>
        <div className="flex shrink-0 items-center pr-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                aria-label={t("aiChat.history.openMenu", "Open menu")}
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => scheduleOpenDeleteConfirm()}
              >
                {deleteLabel}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("aiChat.actions.cancel", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmDelete}
            >
              {deleteLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
