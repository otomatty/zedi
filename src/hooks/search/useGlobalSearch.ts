import { useState, useMemo } from "react";
import i18n from "@/i18n";
import { useSearchPages, useSearchSharedNotes } from "@/hooks/pages/usePageQueries";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { extractPlainText } from "@/lib/contentUtils";
import {
  type MatchType,
  parseSearchQuery,
  determineMatchType,
  extractSmartSnippet,
  highlightKeywords,
  calculateEnhancedScore,
} from "@/lib/searchUtils";
import type { Page } from "@/types/page";
import type { SearchPageResultRow, SearchResultRow } from "@/lib/api/types";

type SharedResultRow = SearchResultRow;

/** note_id ではなく、useSearchPages で既に出ている page id の集合で dedup する(デフォルトノート ID を知らないため)。 */
export function dedupSharedRowsAgainstPersonal<T extends SearchResultRow>(
  rows: readonly T[],
  personalIds: ReadonlySet<string>,
): T[] {
  return rows.filter((r) => !personalIds.has(r.id));
}

export interface SearchResult {
  page: Page;
  matchedText: string;
  highlightedText: string;
  matchType: MatchType;
  score: number;
}

interface GlobalSearchResultBase {
  title: string;
  highlightedText: string;
  matchType: MatchType;
}

export interface GlobalSearchPageResultItem extends GlobalSearchResultBase {
  kind: "page";
  pageId: string;
  noteId: string;
  sourceUrl?: string;
}

export type GlobalSearchResultItem = GlobalSearchPageResultItem;

export function searchPages(pages: Page[], query: string): SearchResult[] {
  if (!query.trim()) return [];

  // スペースで分割して複数キーワードに対応
  const keywords = parseSearchQuery(query);

  if (keywords.length === 0) return [];

  return pages
    .filter((page) => {
      if (page.isDeleted) return false;

      const title = page.title.toLowerCase();
      const content = extractPlainText(page.content).toLowerCase();

      // すべてのキーワードがタイトルまたはコンテンツに含まれる（AND検索）
      return keywords.every(
        (keyword) =>
          title.includes(keyword.toLowerCase()) || content.includes(keyword.toLowerCase()),
      );
    })
    .map((page) => {
      const content = extractPlainText(page.content);

      // マッチタイプを判定
      const matchType = determineMatchType(page.title, content, keywords, query);

      // スコア計算
      const score = calculateEnhancedScore(page, keywords, matchType);

      // スマートスニペット生成
      const matchedText = extractSmartSnippet(content, keywords);
      const highlightedText = highlightKeywords(matchedText, keywords);

      return { page, matchedText, highlightedText, matchType, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

/** dedup は kind="page" のみに作用する。pdf_highlight 行は IDB に無いため落とさず、スコア順で末尾に並ぶ(issue #864)。 */
export function buildGlobalSearchResults(
  personalPages: Page[],
  sharedRows: SharedResultRow[],
  query: string,
  keywords: string[],
  limit = 10,
): GlobalSearchResultItem[] {
  if (query.trim().length < 3 || keywords.length === 0) return [];

  // 中間 sort は不要（最後にまとめて score 降順で並べ直す）。Gemini レビュー指摘。
  // No intermediate sort here — the final merge sorts by score (Gemini review).
  const personal: Array<GlobalSearchPageResultItem & { score: number }> = personalPages
    .filter((page) => !page.isDeleted)
    .map((page) => {
      const content = extractPlainText(page.content);
      const matchType = determineMatchType(page.title, content, keywords, query);
      const score = calculateEnhancedScore(page, keywords, matchType);
      const matchedText = extractSmartSnippet(content, keywords);
      const highlightedText = highlightKeywords(matchedText, keywords);
      return {
        kind: "page",
        pageId: page.id,
        // Issue #825: `Page.noteId` は non-null。Issue #889 Phase 3 で
        // `/pages/:id` を廃止したため、検索結果も常に noteId を保持して
        // `/notes/:noteId/:pageId` に遷移する。
        // Issue #825: `Page.noteId` is non-null. Issue #889 Phase 3 retired
        // `/pages/:id` so search results always carry the note id.
        noteId: page.noteId,
        title: page.title || i18n.t("common.untitledPage"),
        highlightedText,
        matchType,
        sourceUrl: page.sourceUrl,
        score,
      };
    });

  const personalIds = new Set(personal.map((p) => p.pageId));
  const dedupedShared = dedupSharedRowsAgainstPersonal(sharedRows, personalIds);

  const sharedPages: Array<GlobalSearchPageResultItem & { score: number }> = dedupedShared.map(
    (r: SearchPageResultRow) => {
      const preview = r.content_preview ?? "";
      const highlightedText = highlightKeywords(preview, keywords);
      return {
        kind: "page",
        pageId: r.id,
        // Issue #823 / #825 でサーバ側の `note_id` も non-null になった。
        // Issue #889 Phase 3 で `/pages/:id` 経路は廃止。
        // Issues #823 / #825 made the server-side `note_id` non-null too;
        // Issue #889 Phase 3 retired the `/pages/:id` route.
        noteId: r.note_id,
        title: r.title?.trim() ? r.title : i18n.t("common.untitledPage"),
        highlightedText: highlightedText || i18n.t("common.sharedNoteContext"),
        matchType: "content" as MatchType,
        sourceUrl: r.source_url ?? undefined,
        score: 0,
      };
    },
  );

  return [...personal, ...sharedPages]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _s, ...item }) => item);
}

export function useGlobalSearch() {
  const [query, setQuery] = useState("");

  const debouncedQuery = useDebouncedValue(query, 150);

  const { data: serverSearchResults = [] } = useSearchPages(debouncedQuery);
  const { data: sharedResponse } = useSearchSharedNotes(debouncedQuery);
  const sharedResults = sharedResponse?.results ?? [];

  const keywords = useMemo(() => parseSearchQuery(debouncedQuery), [debouncedQuery]);

  const searchResults = useMemo(
    (): GlobalSearchResultItem[] =>
      buildGlobalSearchResults(serverSearchResults, sharedResults, debouncedQuery, keywords),
    [serverSearchResults, sharedResults, debouncedQuery, keywords],
  );

  return {
    query,
    setQuery,
    searchResults,
    hasQuery: query.trim().length >= 3,
  };
}
