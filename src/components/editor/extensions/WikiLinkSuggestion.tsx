import { forwardRef, useEffect, useImperativeHandle, useState, useCallback, useMemo } from "react";
import { cn } from "@zedi/ui";
import { FileText, Plus } from "lucide-react";

export interface SuggestionItem {
  id: string;
  title: string;
  exists: boolean;
}

export interface WikiLinkSuggestionPage {
  id: string;
  title: string;
  isDeleted?: boolean;
}

/**
 * 入力バー（#924 §2）と本文中 `[[` の両方で再利用するため、editor / range / 配置に依存させない。
 * 確定後の処理は `onSelect` の呼び出し側が持つ。
 */
export interface WikiLinkSuggestionProps {
  query: string;
  onSelect: (item: SuggestionItem) => void;
  onClose: () => void;
  /** 呼び出し側で WikiLink のスコープ（個人ページ / 同じノート内）に絞って渡す（Issue #713 Phase 4）。 */
  pages: WikiLinkSuggestionPage[];
}

/** `onKeyDown` が `true` を返すと呼び出し元は既定のキー処理を抑止する。 */
export interface WikiLinkSuggestionHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

/** 最大 5 件。完全一致が無ければ「新規作成」項目も出す。 */
export const WikiLinkSuggestion = forwardRef<WikiLinkSuggestionHandle, WikiLinkSuggestionProps>(
  ({ query, onSelect, onClose, pages }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0);

    // Get matching pages. メモ化して query / pages が変わったときだけ再計算する。
    // Memoized so the O(n) filter/sort only runs when query or pages change,
    // not on every render (e.g. selectedIndex updates while navigating).
    const items = useMemo<SuggestionItem[]>(() => {
      const normalizedQuery = query.toLowerCase().trim();

      // Get existing pages that match
      const matchingPages = pages
        .filter((p) => !p.isDeleted && p.title.toLowerCase().includes(normalizedQuery))
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          title: p.title || "無題のページ",
          exists: true,
        }));

      // If query doesn't match any existing page exactly, add create option
      const exactMatch = pages.find(
        (p) => !p.isDeleted && p.title.toLowerCase() === normalizedQuery,
      );

      const nextItems: SuggestionItem[] = [...matchingPages];

      if (query.trim() && !exactMatch) {
        nextItems.push({
          id: "create-new",
          title: query.trim(),
          exists: false,
        });
      }

      return nextItems;
    }, [query, pages]);

    // Reset selection when items change
    useEffect(() => {
      queueMicrotask(() => setSelectedIndex(0));
    }, [query]);

    const selectItem = useCallback(
      (index: number) => {
        const item = items[index];
        if (item) {
          onSelect(item);
        }
      },
      [items, onSelect],
    );

    useImperativeHandle(ref, () => ({
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === "ArrowUp") {
          setSelectedIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
          return true;
        }

        if (event.key === "ArrowDown") {
          setSelectedIndex((prev) => (prev >= items.length - 1 ? 0 : prev + 1));
          return true;
        }

        if (event.key === "Enter") {
          selectItem(selectedIndex);
          return true;
        }

        if (event.key === "Escape") {
          onClose();
          return true;
        }

        return false;
      },
    }));

    if (items.length === 0) {
      return null;
    }

    return (
      <div
        data-testid="wiki-link-suggestion"
        className="shadow-elevated animate-fade-in border-border bg-popover max-w-[300px] min-w-[200px] overflow-hidden rounded-lg border"
      >
        <div className="p-1">
          {items.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectItem(index)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors",
                index === selectedIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted",
              )}
            >
              {item.exists ? (
                <FileText className="text-muted-foreground h-4 w-4 shrink-0" />
              ) : (
                <Plus className="text-primary h-4 w-4 shrink-0" />
              )}
              <span className="truncate">
                {item.exists ? item.title : `"${item.title}" を作成`}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  },
);

WikiLinkSuggestion.displayName = "WikiLinkSuggestion";
