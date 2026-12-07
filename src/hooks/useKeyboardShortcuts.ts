import { useEffect, useCallback, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useCreateNewPage } from "@/hooks/pages/useCreateNewPage";

interface KeyboardShortcutsOptions {
  onShowShortcuts?: () => void;
}

export function useKeyboardShortcuts(options: KeyboardShortcutsOptions = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { onShowShortcuts } = options;
  const { createNewPage, isCreating } = useCreateNewPage();
  const isCreatingRef = useRef(isCreating);
  useEffect(() => {
    isCreatingRef.current = isCreating;
  }, [isCreating]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const shortcuts: Array<{ match: boolean; handle: () => void }> = [
        {
          match: mod && key === "n",
          handle: () => {
            e.preventDefault();
            if (!isCreatingRef.current) createNewPage();
          },
        },
        {
          match: mod && key === "h",
          handle: () => {
            e.preventDefault();
            if (location.pathname !== "/") navigate("/");
          },
        },
        {
          match: mod && key === "/",
          handle: () => {
            e.preventDefault();
            onShowShortcuts?.();
          },
        },
      ];
      for (const s of shortcuts) {
        if (s.match) {
          s.handle();
          return;
        }
      }
    },
    [navigate, location.pathname, createNewPage, onShowShortcuts],
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}

export interface ShortcutInfo {
  /** `shortcuts.items.${id}` の i18n キー。 */
  id: string;
  key: string;
  category: "navigation" | "page" | "editor";
}

export const KEYBOARD_SHORTCUTS: ShortcutInfo[] = [
  { id: "openSearch", key: "⌘K", category: "navigation" },
  { id: "goHome", key: "⌘H", category: "navigation" },
  { id: "newPage", key: "⌘N", category: "navigation" },
  { id: "showShortcutList", key: "⌘/", category: "navigation" },
  { id: "insertWikiLink", key: "[[", category: "editor" },
  { id: "headingH1", key: "# ", category: "editor" },
  { id: "headingH2", key: "## ", category: "editor" },
  { id: "headingH3", key: "### ", category: "editor" },
  { id: "bulletList", key: "- ", category: "editor" },
  { id: "orderedList", key: "1. ", category: "editor" },
  { id: "blockquote", key: "> ", category: "editor" },
  { id: "codeBlock", key: "```", category: "editor" },
  { id: "bold", key: "**text**", category: "editor" },
  { id: "italic", key: "*text*", category: "editor" },
];

export function getPlatformModifier(): string {
  const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
  return isMac ? "⌘" : "Ctrl+";
}

export function formatShortcutKey(key: string): string {
  const modifier = getPlatformModifier();
  return key.replace("⌘", modifier);
}
