import React from "react";
import { cn, useIsMobile } from "@zedi/ui";
import Container from "@/components/layout/Container";
import { useVirtualKeyboardOffset } from "@/hooks/useVirtualKeyboardOffset";
import { WikiLinkInputBar, type WikiLinkInputBarProps } from "./WikiLinkInputBar";

export const FLOATING_WIKI_LINK_BAR_PADDING_BOTTOM =
  "calc(env(safe-area-inset-bottom) + var(--app-bottom-nav-height, 0px) + 0.5rem)";

export const FLOATING_WIKI_LINK_BAR_PADDING_BOTTOM_DESKTOP =
  "calc(env(safe-area-inset-bottom) + 1.5rem)";

export interface FloatingWikiLinkInputBarProps extends WikiLinkInputBarProps {
  trailingAction?: React.ReactNode;
}

// モバイルでは visualViewport を常時監視し、仮想キーボード分だけ bottom を上げる(issue #927)。
// FAB クリック時の input blur で一瞬下端へ戻らないよう、input の focus ではなくキーボード有無で判定する。
export const FloatingWikiLinkInputBar: React.FC<FloatingWikiLinkInputBarProps> = ({
  trailingAction,
  ...props
}) => {
  const isMobile = useIsMobile();
  const keyboardOffset = useVirtualKeyboardOffset(isMobile);

  // キーボードが出ているときは下部ナビ・safe-area の余白は無効化する
  // （キーボードに既に隠れているため）。0.5rem だけ視覚的なすき間を確保。
  // When the keyboard is up the bottom-nav and safe-area paddings are
  // hidden behind the keyboard anyway, so collapse them to a single 0.5rem
  // gap to keep the bar visually pinned to the keyboard top edge.
  const isKeyboardOpen = isMobile && keyboardOffset > 0;
  const bottomStyle = isKeyboardOpen ? `${keyboardOffset}px` : undefined;

  return (
    <div
      data-testid="floating-wiki-link-input-bar"
      className={cn(
        "pointer-events-none fixed right-0 bottom-0 left-0 z-40",
        !isKeyboardOpen && "pb-[var(--floating-bar-pb)] md:pb-[var(--floating-bar-pb-md)]",
      )}
      style={
        {
          bottom: bottomStyle,
          "--floating-bar-pb": FLOATING_WIKI_LINK_BAR_PADDING_BOTTOM,
          "--floating-bar-pb-md": FLOATING_WIKI_LINK_BAR_PADDING_BOTTOM_DESKTOP,
          ...(isKeyboardOpen ? { paddingBottom: "0.5rem" } : {}),
        } as React.CSSProperties
      }
    >
      <Container className="pointer-events-auto flex items-end gap-2">
        <WikiLinkInputBar {...props} fillWidth className="min-w-0 flex-1" />
        {trailingAction}
      </Container>
    </div>
  );
};

export default FloatingWikiLinkInputBar;
