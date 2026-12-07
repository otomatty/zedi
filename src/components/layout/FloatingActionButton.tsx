import React, { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@zedi/ui";
import { cn } from "@zedi/ui";
import { useCreateNewPage } from "@/hooks/pages/useCreateNewPage";
import { FABMenu, type FABMenuOption } from "./FABMenu";
import { WebClipperDialog } from "@/components/editor/WebClipperDialog";
import { ImageCreateDialog } from "./ImageCreateDialog";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@zedi/ui";
import { useAuth } from "@/hooks/auth/useAuth";
import { useFloatingActionButtonHandlers } from "./useFloatingActionButtonHandlers";

/** `noteId` 指定時はノート配下ページとして作成し、`/notes/:noteId/:pageId` へ遷移する。 */
type FloatingActionButtonProps = {
  noteId?: string;
  /** 未サインイン時は FAB 自体を描画しない（ページ作成はサインイン必須、Issue #1020）。 */
  hiddenOptions?: FABMenuOption[];
};

const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  noteId,
  hiddenOptions: extraHiddenOptions,
}) => {
  const { t } = useTranslation();
  const { createNewPage, isCreating } = useCreateNewPage({ noteId });
  const { isSignedIn } = useAuth();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isWebClipperOpen, setIsWebClipperOpen] = useState(false);
  const [isImageDialogOpen, setIsImageDialogOpen] = useState(false);

  useEffect(() => {
    if (!isSignedIn) {
      // サインアウト遷移ではコンポーネントは unmount されず `null` を返すだけ
      // なので、開いたままのメニュー / ダイアログ状態が残ると再サインイン時に
      // 突然再表示される。ローカル UI 状態をここで畳む（PR #1023 CodeRabbit）。
      // On sign-out the component stays mounted and merely renders null, so
      // stale open-menu/dialog state would resurface on the next sign-in.
      // Collapse the local UI state here (PR #1023 CodeRabbit review).
      queueMicrotask(() => {
        setIsMenuOpen(false);
        setIsWebClipperOpen(false);
        setIsImageDialogOpen(false);
      });
    }
  }, [isSignedIn]);

  const handlers = useFloatingActionButtonHandlers({
    createNewPage,
    setIsWebClipperOpen,
    setIsImageDialogOpen,
    noteId,
  });

  const hiddenOptions: FABMenuOption[] | undefined =
    extraHiddenOptions && extraHiddenOptions.length > 0 ? extraHiddenOptions : undefined;

  // ページ作成はサインイン必須（Issue #1020 でゲストのローカル作成を廃止）。
  // FAB のメニューは全てページ作成系のため、未サインイン時は FAB 自体を出さない。
  // Page creation requires sign-in (guest-local creation was retired by issue
  // #1020). Every FAB menu option creates a page, so hide the FAB for guests.
  if (!isSignedIn) {
    return null;
  }

  const fabButton = (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            data-testid="home-fab"
            aria-label={t("common.createPageAction")}
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            disabled={isCreating}
            className={cn(
              "h-16 w-16 rounded-full",
              "shadow-elevated",
              "transition-all duration-300 ease-in-out",
              "hover:bg-primary hover:scale-105",
              // FAB の + / × を 16px（Tailwind size-4）で表示する。
              // Button 基底も [&_svg]:size-4 だが、意図を明示するため付与する。
              "[&_svg]:size-4",
              isMenuOpen && "bg-muted-foreground hover:bg-muted-foreground",
            )}
          >
            {isMenuOpen ? <X /> : <Plus />}
          </Button>
        </TooltipTrigger>
        {!isMenuOpen && <TooltipContent side="left">{t("common.createPageAction")}</TooltipContent>}
      </Tooltip>
    </TooltipProvider>
  );

  return (
    <>
      <FABMenu
        open={isMenuOpen}
        onOpenChange={setIsMenuOpen}
        onSelect={handlers.handleMenuSelect}
        trigger={fabButton}
        hiddenOptions={hiddenOptions}
      />

      {isSignedIn && (
        <WebClipperDialog
          open={isWebClipperOpen}
          onOpenChange={setIsWebClipperOpen}
          onClipped={handlers.handleWebClipped}
        />
      )}

      <ImageCreateDialog
        open={isImageDialogOpen}
        onOpenChange={setIsImageDialogOpen}
        onCreated={handlers.handleImageCreated}
      />
    </>
  );
};

export default FloatingActionButton;
