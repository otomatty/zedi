import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useGlobalSearch } from "@/hooks/search/useGlobalSearch";
import type { GlobalSearchResultItem } from "@/hooks/search/useGlobalSearch";

interface GlobalSearchContextValue {
  query: string;
  setQuery: (value: string) => void;
  searchResults: GlobalSearchResultItem[];
  hasQuery: boolean;
  // `pdf_highlight` は派生 Zedi ページがあればそちら、なければ `/sources/:sourceId/pdf#page=N` へ遷移する。
  handleSelect: (item: GlobalSearchResultItem) => void;
  handleSearchSubmit: () => void;
  focusSearchInput: () => void;
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const GlobalSearchContext = createContext<GlobalSearchContextValue | null>(null);

export function resolveSearchResultUrl(item: GlobalSearchResultItem): string {
  return `/notes/${item.noteId}/${item.pageId}`;
}

export function GlobalSearchProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { query, setQuery, searchResults, hasQuery } = useGlobalSearch();
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const handleSelect = useCallback(
    (item: GlobalSearchResultItem) => {
      navigate(resolveSearchResultUrl(item));
    },
    [navigate],
  );

  const handleSearchSubmit = useCallback(() => {
    const q = query.trim();
    if (q) {
      navigate(`/search?q=${encodeURIComponent(q)}`);
    }
  }, [query, navigate]);

  const focusSearchInput = useCallback(() => {
    const el = document.getElementById("header-search-input") as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  // value をメモ化し、検索状態が変わったときだけ参照を更新する。
  // Memoize so consumers re-render only when the underlying search state
  // changes, not on every Provider render (callbacks are already stable).
  const value = useMemo<GlobalSearchContextValue>(
    () => ({
      query,
      setQuery,
      searchResults,
      hasQuery,
      handleSelect,
      handleSearchSubmit,
      focusSearchInput,
      isOpen,
      open,
      close,
    }),
    [
      query,
      setQuery,
      searchResults,
      hasQuery,
      handleSelect,
      handleSearchSubmit,
      focusSearchInput,
      isOpen,
      open,
      close,
    ],
  );

  return <GlobalSearchContext.Provider value={value}>{children}</GlobalSearchContext.Provider>;
}

export function useGlobalSearchContext(): GlobalSearchContextValue {
  const ctx = useContext(GlobalSearchContext);
  if (!ctx) {
    throw new Error("useGlobalSearchContext must be used within GlobalSearchProvider");
  }
  return ctx;
}

export function useGlobalSearchContextOptional(): GlobalSearchContextValue | null {
  return useContext(GlobalSearchContext);
}
