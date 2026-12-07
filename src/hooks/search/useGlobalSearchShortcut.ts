import { useEffect } from "react";

/** useEditorWikiLinkShortcuts が capture phase で Cmd+K を消費した場合は、event.defaultPrevented を見て何もしない(issue #928)。 */
export function useGlobalSearchShortcut(onOpen: () => void) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd+K (Mac) or Ctrl+K (Windows/Linux)
      if (!((e.metaKey || e.ctrlKey) && e.key === "k")) return;
      // capture phase の他リスナー（エディタショートカット等）が消費済みなら
      // グローバル検索は呼ばない（issue #928 の衝突回避）。
      // Skip when an earlier capture-phase listener already consumed the
      // event (issue #928 collision guard).
      if (e.defaultPrevented) return;
      e.preventDefault();
      onOpen();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onOpen]);
}
