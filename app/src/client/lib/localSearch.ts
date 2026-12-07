import type { PageListItem } from "../../shared/types";

// オフライン時の検索の代替。サーバーの全文索引は使えない。
export function searchLoadedPages(
  pages: readonly PageListItem[],
  query: string,
  limit = 20,
): PageListItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const seen = new Set<string>();
  const hits: PageListItem[] = [];
  for (const page of pages) {
    if (hits.length >= limit) break;
    if (seen.has(page.id)) continue;
    if (!`${page.title}\n${page.preview}`.toLowerCase().includes(needle)) continue;
    seen.add(page.id);
    hits.push(page);
  }
  return hits;
}
