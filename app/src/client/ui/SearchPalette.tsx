import type { HtmlEscapedString } from "hono/utils/html";
import { useEffect, useState } from "hono/jsx/dom";
import type { PageListItem } from "../../shared/types";
import { useQuery } from "../lib/query";
import { CommandPalette } from "./CommandPalette";

/** Search results; `offline` marks a local match over pages this device has loaded. */
export interface SearchResult {
  items: PageListItem[];
  offline: boolean;
}

/** Debounces a fast-changing value (palette input) before it hits the search API. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/**
 * ⌘K page search. It owns the query, so closing the palette (which unmounts it) forgets the
 * previous search and reopening starts empty.
 * ⌘K のページ検索。入力を自分で持つため、閉じると前回の検索を忘れ、開き直すと空から始まる。
 */
export function SearchPalette(props: {
  search(query: string): Promise<SearchResult>;
  online: boolean;
  noteId?: string;
  noteTitle?: string;
  canCreate?: boolean;
  onCreate?(title: string): void;
  onAskAi?(query: string): void;
  onSelect(page: { id: string }): void;
  onClose(): void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const [query, setQuery] = useState("");
  const term = query.trim();
  const debouncedQuery = useDebounced(term, 150);
  const results = useQuery({
    queryKey: ["search", props.noteId, props.online, debouncedQuery],
    queryFn: async () => ({
      term: debouncedQuery,
      result: debouncedQuery ? await props.search(debouncedQuery) : undefined,
    }),
    staleTime: 10_000,
  });
  const result = results.data?.term === term ? results.data.result : undefined;
  const failed = term !== "" && term === debouncedQuery && results.isError;
  const searching = term !== "" && !result && !failed;
  const pages = (result?.items ?? []).map((page) => ({
    id: page.id,
    label: page.title,
    snippet: page.preview,
    icon: "page" as const,
    onSelect: () => props.onSelect(page),
  }));
  const commands = [];
  if (term && !searching) {
    const { onCreate, onAskAi } = props;
    if (props.canCreate !== false && onCreate) {
      commands.push({
        id: "command:create",
        label: `「${term}」というページを作る`,
        icon: "plus" as const,
        command: true,
        onSelect: () => onCreate(term),
      });
    }
    if (onAskAi) {
      commands.push({
        id: "command:ask-ai",
        label: `AI に「${term}」について聞く`,
        icon: "pen" as const,
        command: true,
        onSelect: () => onAskAi(term),
      });
    }
  }

  return (
    <CommandPalette
      open
      items={[...pages, ...commands]}
      filterLocally={false}
      noteTitle={props.noteTitle}
      showPreview
      offline={result?.offline ?? !props.online}
      message={failed ? "検索できませんでした。" : searching ? "検索中…" : undefined}
      onQueryChange={setQuery}
      onClose={props.onClose}
      onSelect={(item) => item.onSelect()}
    />
  );
}
