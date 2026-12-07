import React from "react";
import { cn } from "@zedi/ui";
import { HeaderSearchBar } from "./Header/HeaderSearchBar";
import Container from "@/components/layout/Container";
import { useGlobalSearchContextOptional } from "@/contexts/GlobalSearchContext";
import { useHeaderActions } from "@/contexts/HeaderActionsContext";

interface MobileHeaderProps {
  className?: string;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({ className }) => {
  const searchContext = useGlobalSearchContextOptional();
  const hasSearchContext = searchContext != null;
  const headerActions = useHeaderActions();

  return (
    <header
      className={cn(
        "border-border sticky top-0 z-50 h-16 border-b",
        "bg-background/95 supports-[backdrop-filter]:bg-background/60 backdrop-blur",
        className,
      )}
    >
      <Container className="flex h-16 items-center gap-1 py-2">
        <div
          ref={headerActions?.setLeftSlot ?? null}
          className="flex shrink-0 items-center gap-1 empty:hidden"
          data-testid="header-left-slot"
        />
        {/* Note switching is now handled per-page via `NoteTitleSwitcher`,
            so the mobile header keeps just the search input and the
            page-supplied left/right slots.
            ノート切替は各画面の `NoteTitleSwitcher` に統合済みのため、
            モバイルヘッダーは検索とスロットのみを残す。 */}
        {hasSearchContext && (
          <div className="min-w-0 flex-1">
            <HeaderSearchBar />
          </div>
        )}
        <div
          ref={headerActions?.setRightSlot ?? null}
          className="flex shrink-0 items-center gap-1 empty:hidden"
          data-testid="header-right-slot"
        />
      </Container>
    </header>
  );
};

export default MobileHeader;
