import React from "react";
import type { Editor } from "@tiptap/core";
import type { WikiLinkSuggestionState } from "../extensions/wikiLinkSuggestionPlugin";
import {
  WikiLinkSuggestion,
  type SuggestionItem,
  type WikiLinkSuggestionHandle,
} from "../extensions/WikiLinkSuggestion";
import { useWikiLinkCandidates } from "@/hooks/wiki/useWikiLinkCandidates";

interface WikiLinkSuggestionLayerProps {
  editor: Editor | null;
  suggestionState: WikiLinkSuggestionState | null;
  position: { top: number; left: number } | null;
  suggestionRef: React.RefObject<WikiLinkSuggestionHandle | null>;
  onSelect: (item: SuggestionItem) => void;
  onClose: () => void;
  /** 候補の絞り込みスコープ。個人 (`null`) / 同一ノート (`string`)。Issue #713 Phase 4。 */
  pageNoteId: string | null;
}

/** 確定時の範囲置換は `onSelect` 側（`useSuggestionEffects`）で行う。 */
export const WikiLinkSuggestionLayer: React.FC<WikiLinkSuggestionLayerProps> = ({
  editor,
  suggestionState,
  position,
  suggestionRef,
  onSelect,
  onClose,
  pageNoteId,
}) => {
  const { pages } = useWikiLinkCandidates(pageNoteId);

  if (!suggestionState?.active || !suggestionState.range || !position || !editor) return null;

  return (
    <div
      className="absolute z-50"
      style={{
        top: position.top,
        left: position.left,
      }}
    >
      <WikiLinkSuggestion
        ref={suggestionRef}
        query={suggestionState.query}
        onSelect={onSelect}
        onClose={onClose}
        pages={pages}
      />
    </div>
  );
};
