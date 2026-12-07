import React from "react";
import type { Editor } from "@tiptap/core";
import type { TagSuggestionState } from "../extensions/tagSuggestionPlugin";
import {
  TagSuggestion,
  type TagSuggestionItem,
  type TagSuggestionHandle,
} from "../extensions/TagSuggestion";
import { useTagCandidates } from "@/hooks/tags/useTagCandidates";

interface TagSuggestionLayerProps {
  editor: Editor | null;
  suggestionState: TagSuggestionState | null;
  position: { top: number; left: number } | null;
  suggestionRef: React.RefObject<TagSuggestionHandle | null>;
  onSelect: (item: TagSuggestionItem) => void;
  onClose: () => void;
  /** 候補の絞り込みスコープ。WikiLinkSuggestionLayer と同じ規則で個人 (`null`) / 同一ノート (`string`) に絞る。 */
  pageNoteId: string | null;
}

export const TagSuggestionLayer: React.FC<TagSuggestionLayerProps> = ({
  editor,
  suggestionState,
  position,
  suggestionRef,
  onSelect,
  onClose,
  pageNoteId,
}) => {
  // ポップオーバーが open のときだけ候補（特にゴーストタグの fetch）を実行する。
  // `useTagCandidates` は `enabled` でクエリを抑止するので、`#` が打鍵されるまで
  // IndexedDB / API を叩かない（gemini-code-assist のレビュー指摘）。
  // Only fetch candidates while the popover is active so the ghost-tag query
  // does not hit IndexedDB / the network until the user types `#`. The hook
  // now accepts an `enabled` flag to gate its react-query call (review
  // feedback from gemini-code-assist).
  const isActive = Boolean(suggestionState?.active);
  const { candidates } = useTagCandidates(pageNoteId, { enabled: isActive });

  if (!suggestionState?.active || !suggestionState.range || !position || !editor) return null;

  return (
    <div
      className="absolute z-50"
      style={{
        top: position.top,
        left: position.left,
      }}
    >
      <TagSuggestion
        ref={suggestionRef}
        query={suggestionState.query}
        range={suggestionState.range}
        onSelect={onSelect}
        onClose={onClose}
        candidates={candidates}
      />
    </div>
  );
};
