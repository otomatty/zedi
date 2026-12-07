import { useCallback, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/core";

/** デスクトップの EditorBubbleMenu の shouldShow と同じ条件で出す（issue #929: モバイルでは BubbleMenu がキーボードと干渉する）。 */
export function useMobileSelectionVisible(editor: Editor | null): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!editor) return noop;
      editor.on("selectionUpdate", onChange);
      editor.on("focus", onChange);
      editor.on("blur", onChange);
      editor.on("transaction", onChange);
      return () => {
        editor.off("selectionUpdate", onChange);
        editor.off("focus", onChange);
        editor.off("blur", onChange);
        editor.off("transaction", onChange);
      };
    },
    [editor],
  );

  const getSnapshot = useCallback(() => computeVisible(editor), [editor]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function computeVisible(editor: Editor | null): boolean {
  if (!editor) return false;
  if (!editor.isEditable) return false;
  if (!editor.view?.hasFocus?.()) return false;
  if (editor.isActive("codeBlock")) return false;
  if (!editor.state.selection.empty) return true;
  return editor.isActive("wikiLink");
}

function noop(): void {
  // no-op cleanup used while editor is null.
}

function getServerSnapshot(): boolean {
  // SSR: editors are never focused. / SSR has no editor focus.
  return false;
}
