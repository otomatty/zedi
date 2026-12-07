import React, { useCallback } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";
import { usePageByTitle, useGhostLinkReferenced } from "@/hooks/pages/usePageQueries";
import { WikiLinkPreviewContent } from "@/components/wikiLink/WikiLinkPreviewContent";
import { useWikiLinkHover } from "./useWikiLinkHover";

interface WikiLinkHoverCardLayerProps {
  editor: Editor | null;
  editorContainerRef: React.RefObject<HTMLDivElement | null>;
  onLinkClick: (title: string) => void;
}

const CARD_WIDTH = 256;
const VIEWPORT_PADDING = 8;
const FLIP_THRESHOLD = 200;

/** モバイルでは長押しで表示する。入力中はカードを非表示にする。 */
export const WikiLinkHoverCardLayer: React.FC<WikiLinkHoverCardLayerProps> = ({
  editor,
  editorContainerRef,
  onLinkClick,
}) => {
  const { target, isVisible, cardRef, closeCard, handleCardMouseEnter, handleCardMouseLeave } =
    useWikiLinkHover(editor, editorContainerRef);

  // 旧ゲストストア (`pageStore`) は Issue #1020 で廃止したため、リポジトリ
  // （IndexedDB）ベースのクエリでページ解決とゴースト参照判定を行う。
  // The legacy guest store (`pageStore`) was retired by issue #1020; resolve
  // the page and the ghost-reference state via the repository (IndexedDB).
  const { data: resolvedPage } = usePageByTitle(target?.title ?? "");
  const page = resolvedPage ?? undefined;

  const { data: ghostReferenced = false } = useGhostLinkReferenced(target?.title ?? "");
  const referenced = !page && ghostReferenced;

  const handleCardClick = useCallback(() => {
    if (!target) return;
    closeCard();
    onLinkClick(target.title);
  }, [target, onLinkClick, closeCard]);

  if (!isVisible || !target) return null;

  const left = Math.max(
    VIEWPORT_PADDING,
    Math.min(target.rect.left, window.innerWidth - CARD_WIDTH - VIEWPORT_PADDING),
  );
  const spaceBelow = window.innerHeight - target.rect.bottom;
  const flipAbove = spaceBelow < FLIP_THRESHOLD;

  const cardStyle: React.CSSProperties = {
    position: "fixed",
    left,
    top: flipAbove ? undefined : target.rect.bottom + 4,
    bottom: flipAbove ? window.innerHeight - target.rect.top + 4 : undefined,
    zIndex: 50,
  };

  return createPortal(
    <div
      ref={cardRef}
      style={cardStyle}
      className="bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 w-64 rounded-md border p-4 shadow-md"
      onMouseEnter={handleCardMouseEnter}
      onMouseLeave={handleCardMouseLeave}
    >
      <WikiLinkPreviewContent
        title={target.title}
        page={page}
        exists={!!page}
        referenced={referenced}
        onClick={handleCardClick}
      />
    </div>,
    document.body,
  );
};
