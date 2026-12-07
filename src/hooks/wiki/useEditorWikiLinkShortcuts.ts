import { useEffect } from "react";
import type { Editor } from "@tiptap/core";

export interface UseEditorWikiLinkShortcutsOptions {
  editor: Editor | null;
  focusInputBar: () => void;
  convertSelectionToWikiLink: () => Promise<void>;
  isReadOnly?: boolean;
}

/**
 * グローバル検索と Tiptap `Link` の `Mod-k` と衝突するため、リスナーは capture phase で登録し、
 * 消費時に `preventDefault()` と `stopPropagation()` を呼ぶ。`useGlobalSearchShortcut` は `defaultPrevented` を見て早期 return する。
 */
export function useEditorWikiLinkShortcuts({
  editor,
  focusInputBar,
  convertSelectionToWikiLink,
  isReadOnly,
}: UseEditorWikiLinkShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // IME 変換中はキー入力をフックしない（日本語等）。
      // Don't intercept while an IME composition is in progress (CJK input).
      if (event.isComposing) return;
      // Alt 併用は別ショートカット領域に予約する。
      // Reserve Alt-modified combinations for other shortcuts.
      if (event.altKey) return;
      if (!editor || !editor.isEditable || isReadOnly) return;
      if (!editor.isFocused) return;

      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;

      // Caps Lock 等で `event.key` が大文字になっても拾えるよう `toLowerCase()`
      // で正規化する（Codex P2: Caps Lock 中の `Cmd+K` が無視されていた問題）。
      // Normalize case so Caps Lock-uppercased `event.key` still matches
      // (Codex P2: previously Cmd+K was skipped while Caps Lock was on).
      const normalizedKey = event.key.toLowerCase();

      // Cmd/Ctrl + K (Shift 無し) → 入力バーへフォーカス。
      // Cmd/Ctrl + K (no Shift) → focus the Wiki Link input bar.
      if (!event.shiftKey && normalizedKey === "k") {
        event.preventDefault();
        event.stopPropagation();
        focusInputBar();
        return;
      }

      // Cmd/Ctrl + Shift + L → 選択範囲を Wiki Link 化。
      // Cmd/Ctrl + Shift + L → convert selection to wiki link.
      if (event.shiftKey && normalizedKey === "l") {
        const { from, to } = editor.state.selection;
        // 空選択は no-op、preventDefault も呼ばない（受け入れ条件）。
        // Empty selection is a no-op; do not even preventDefault (issue #928 AC).
        if (from === to) return;
        event.preventDefault();
        event.stopPropagation();
        // 非同期処理の rejection はログだけ取る。document の keydown ハンドラ
        // 経由で unhandled rejection を出さないための防御（CodeRabbit / Gemini）。
        // Swallow rejections after logging; prevents unhandled promise
        // rejections from leaking out of the document keydown handler
        // (CodeRabbit / Gemini review).
        void convertSelectionToWikiLink().catch((error: unknown) => {
          console.error("[useEditorWikiLinkShortcuts] convertSelectionToWikiLink failed", error);
        });
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [editor, focusInputBar, convertSelectionToWikiLink, isReadOnly]);
}
