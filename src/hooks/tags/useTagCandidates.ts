import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRepository } from "@/hooks/pages/usePageQueries";
import { useWikiLinkCandidates } from "@/hooks/wiki/useWikiLinkCandidates";

export interface TagSuggestionCandidate {
  name: string;
  exists: boolean;
  /** 解決済みのページ id。`exists === true` のときだけ非 null。 */
  targetId: string | null;
}

export interface UseTagCandidatesResult {
  candidates: TagSuggestionCandidate[];
  isLoading: boolean;
}

/** `enabled: false` でゴーストタグの fetch（IndexedDB）を止める。ポップオーバー閉時の無駄な問い合わせを避けるため。 */
export interface UseTagCandidatesOptions {
  enabled?: boolean;
}

/**
 * 候補は現スコープのページタイトルと、未解決のゴーストタグ（`linkType === 'tag'`）の 2 系統。
 * 大文字小文字を無視して重複排除し、ページタイトル由来は `exists: true` と `targetId` を持つ。
 */
export function useTagCandidates(
  pageNoteId: string | null | undefined,
  options?: UseTagCandidatesOptions,
): UseTagCandidatesResult {
  const isEnabled = options?.enabled ?? true;
  const { pages, isLoading: isPagesLoading } = useWikiLinkCandidates(pageNoteId);
  const { getRepository, userId, isLoaded } = useRepository();

  // ゴーストタグは別クエリで取得してキャッシュする。pageNoteId をキーに含めて
  // ノート切替時に再フェッチさせる。`enabled` が false のとき (ポップオーバー
  // 非表示時) はクエリ自体を停止し、IndexedDB を叩かない。Ghost タグは
  // 「他ページで未解決のまま使われているタグ」を補完するための補助情報なので、
  // ロード遅延は致命的ではない。
  // Ghost tags are loaded in a separate, cached query keyed by pageNoteId so
  // switching scope re-fetches. When `enabled` is false (popover closed) the
  // query is suspended so no IndexedDB read fires. They're a secondary input,
  // so being slightly late after enabling is acceptable (the popover still
  // works with page titles alone).
  const ghostTagsQuery = useQuery({
    queryKey: ["tag-candidates", "ghost", userId, pageNoteId ?? null],
    queryFn: async (): Promise<string[]> => {
      const repo = await getRepository();
      const all = await repo.getGhostLinks(userId);
      return all
        .filter((g) => g.linkType === "tag")
        .map((g) => g.linkText.trim())
        .filter((t): t is string => t.length > 0);
    },
    enabled: isLoaded && isEnabled,
    staleTime: 1000 * 30, // 30s — popover use case tolerates short staleness
  });

  return useMemo<UseTagCandidatesResult>(() => {
    const seen = new Set<string>();
    const candidates: TagSuggestionCandidate[] = [];

    for (const page of pages) {
      if (page.isDeleted) continue;
      const trimmed = page.title.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ name: trimmed, exists: true, targetId: page.id });
    }

    for (const name of ghostTagsQuery.data ?? []) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ name, exists: false, targetId: null });
    }

    return {
      candidates,
      isLoading: isPagesLoading || ghostTagsQuery.isLoading,
    };
  }, [pages, ghostTagsQuery.data, ghostTagsQuery.isLoading, isPagesLoading]);
}
