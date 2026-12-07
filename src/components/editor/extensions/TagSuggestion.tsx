import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { cn } from "@zedi/ui";
import { Hash, Plus } from "lucide-react";
import type { TagSuggestionCandidate } from "@/hooks/tags/useTagCandidates";

export interface TagSuggestionItem {
  name: string;
  exists: boolean;
  /** `exists === true` のときのみ非 null。 */
  targetId: string | null;
}

interface TagSuggestionProps {
  query: string;
  /** このコンポーネントは読まない。確定時の置換は呼び出し側が `onSelect` で行う（`WikiLinkSuggestion` と形を揃える）。 */
  range: { from: number; to: number };
  onSelect: (item: TagSuggestionItem) => void;
  onClose: () => void;
  candidates: TagSuggestionCandidate[];
}

/** `onKeyDown` が `true` を返すと呼び出し元は既定のキー処理を抑止する。 */
export interface TagSuggestionHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

const MAX_VISIBLE = 5;

export const TagSuggestion = forwardRef<TagSuggestionHandle, TagSuggestionProps>(
  ({ query, candidates, onSelect, onClose }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0);

    const items = useMemo<TagSuggestionItem[]>(() => {
      const normalized = query.trim().toLowerCase();
      // `MAX_VISIBLE` のスライス前に「完全一致を先頭」へ並べ替えるのが要点。
      // これをやらないと、6 件目以降に完全一致がいた場合に表示から漏れたうえで
      // `exactMatch` が truthy になり「新規作成」項目も追加されないため、ユーザが
      // 完全一致候補を選択できなくなる（gemini-code-assist のレビュー指摘）。
      // Sort exact-match candidates to the front BEFORE slicing to MAX_VISIBLE.
      // Without this, a candidate matching the query exactly but sitting outside
      // the first 5 includes-matches gets dropped from the visible list while
      // `exactMatch` is still truthy, so the "create new" fallback also doesn't
      // fire — leaving the user unable to select the exact tag (gemini review).
      const filtered = normalized
        ? candidates.filter((c) => c.name.toLowerCase().includes(normalized))
        : candidates;
      const sorted = [...filtered].sort((a, b) => {
        const aExact = a.name.toLowerCase() === normalized;
        const bExact = b.name.toLowerCase() === normalized;
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
        return 0;
      });
      const matching = sorted.slice(0, MAX_VISIBLE).map<TagSuggestionItem>((c) => ({
        name: c.name,
        exists: c.exists,
        targetId: c.targetId,
      }));

      const exactMatch = candidates.find((c) => c.name.toLowerCase() === normalized);
      const result = [...matching];
      if (query.trim() && !exactMatch) {
        result.push({ name: query.trim(), exists: false, targetId: null });
      }
      return result;
    }, [query, candidates]);

    // クエリ変更ごとに選択位置をリセット。再描画後に走るよう microtask で
    // 倒すのは `WikiLinkSuggestion` と同じ手法（ちらつき防止）。
    // Reset highlight on every query change; same microtask trick as
    // `WikiLinkSuggestion` to avoid intermediate flicker.
    useEffect(() => {
      queueMicrotask(() => setSelectedIndex(0));
    }, [query]);

    const selectItem = useCallback(
      (index: number) => {
        const item = items[index];
        if (item) onSelect(item);
      },
      [items, onSelect],
    );

    useImperativeHandle(ref, () => ({
      onKeyDown: (event: KeyboardEvent) => {
        if (items.length === 0) {
          // Esc は常に閉じる、それ以外は素通し（タイピング継続を妨げない）。
          // Esc still closes; everything else falls through to keep typing.
          if (event.key === "Escape") {
            onClose();
            return true;
          }
          return false;
        }

        if (event.key === "ArrowUp") {
          setSelectedIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
          return true;
        }

        if (event.key === "ArrowDown") {
          setSelectedIndex((prev) => (prev >= items.length - 1 ? 0 : prev + 1));
          return true;
        }

        if (event.key === "Enter" || event.key === "Tab") {
          // Enter / Tab どちらでも確定する（受け入れ条件）。
          // Both Enter and Tab confirm — matches the issue's acceptance criteria.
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
        data-testid="tag-suggestion"
        className="shadow-elevated animate-fade-in border-border bg-popover max-w-[300px] min-w-[200px] overflow-hidden rounded-lg border"
      >
        <div className="p-1">
          {items.map((item, index) => (
            <button
              key={`${item.name}-${item.exists ? "ex" : "new"}-${item.targetId ?? "none"}`}
              onClick={() => selectItem(index)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors",
                index === selectedIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted",
              )}
            >
              {item.exists ? (
                <Hash className="text-muted-foreground h-4 w-4 shrink-0" />
              ) : (
                <Plus className="text-primary h-4 w-4 shrink-0" />
              )}
              <span className="truncate">
                {item.exists ? `#${item.name}` : `"#${item.name}" を作成`}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  },
);

TagSuggestion.displayName = "TagSuggestion";
