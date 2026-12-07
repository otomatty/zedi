import React, { useEffect, useRef, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/core";
import { cn } from "@zedi/ui";
import { useTranslation } from "react-i18next";
import { WikiLinkSuggestion } from "./extensions/WikiLinkSuggestion";
import { useWikiLinkInputBar } from "./useWikiLinkInputBar";

export interface WikiLinkInputBarProps {
  editor: Editor | null;
  /** referenced チェック / 自己参照除外のスコープに使う。 */
  pageId?: string;
  /** `null` は個人ページ、文字列ならそのノートのページ。`useWikiLinkCandidates` のスコープに渡す（issue #713 Phase 4）。 */
  pageNoteId: string | null;
  className?: string;
  fillWidth?: boolean;
  /** `Cmd/Ctrl+K`（`useEditorWikiLinkShortcuts`）から外部で入力欄にフォーカスするためのハンドル（issue #928）。 */
  focusInputBarRef?: MutableRefObject<(() => void) | null>;
}

/** フォーカス時にエディタのカーソル位置を退避し、確定時にその位置へ挿入してからエディタへフォーカスを戻す。 */
export const WikiLinkInputBar: React.FC<WikiLinkInputBarProps> = ({
  editor,
  pageId,
  pageNoteId,
  className,
  fillWidth = false,
  focusInputBarRef,
}) => {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  // imperative ハンドル: 親（TiptapEditor 経由のショートカットフック）が
  // バーの input にフォーカスを移すための関数を ref に割り当てる。unmount
  // 時に null クリアして dangling reference を残さない。
  // Imperative handle: parent (the shortcut hook wired through TiptapEditor)
  // gets a function to focus the bar's input. Cleared on unmount to avoid
  // dangling references.
  useEffect(() => {
    if (!focusInputBarRef) return;
    focusInputBarRef.current = () => {
      inputRef.current?.focus();
    };
    return () => {
      focusInputBarRef.current = null;
    };
  }, [focusInputBarRef]);

  const {
    value,
    setValue,
    pages,
    showSuggestions,
    suggestionRef,
    handleFocus,
    handleBlur,
    handleKeyDown,
    handleSuggestionSelect,
    handleSuggestionClose,
  } = useWikiLinkInputBar({ editor, pageId, pageNoteId });

  return (
    <div
      className={cn("pointer-events-auto flex flex-col items-stretch gap-2", className)}
      data-testid="wiki-link-input-bar"
    >
      {showSuggestions && (
        // mousedown を抑止することで候補クリック時に入力欄が blur せず、
        // クリック→確定の流れがそのまま走るようにする（リスト全体に効く）。
        // input の `onBlur` が先に発火するとリストが unmount され、後続の
        // click イベントが届かない問題を回避する。
        // Prevent the default mousedown action so clicking a candidate does
        // not blur the input — without this the list would unmount on blur
        // and the click event would never reach the candidate row.
        <div className="self-stretch" onMouseDown={(e) => e.preventDefault()}>
          <WikiLinkSuggestion
            ref={suggestionRef}
            query={value}
            pages={pages}
            onSelect={handleSuggestionSelect}
            onClose={handleSuggestionClose}
          />
        </div>
      )}
      <input
        ref={inputRef}
        data-testid="wiki-link-input-bar-input"
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder={t("common.wikiLinkInputBar.placeholder")}
        aria-label={t("common.wikiLinkInputBar.ariaLabel")}
        disabled={!editor}
        className={cn(
          "h-12 rounded-full px-5",
          fillWidth ? "w-full min-w-0" : "w-[min(20rem,calc(100vw-7rem))]",
          "bg-secondary/80 text-secondary-foreground placeholder:text-muted-foreground",
          "shadow-lg backdrop-blur-sm",
          "border border-transparent",
          "focus:border-ring focus:bg-secondary focus:ring-ring/40 focus:ring-2 focus:outline-none",
          "transition-colors duration-150",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      />
    </div>
  );
};

export default WikiLinkInputBar;
