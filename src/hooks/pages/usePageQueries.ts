import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/auth/useAuth";
import { useCallback, useEffect, useState, useRef } from "react";
import {
  runApiSync,
  getSyncStatus,
  subscribeSyncStatus,
  resetSyncFailures,
  type SyncStatus,
} from "@/lib/sync";
import { createStorageAdapter } from "@/lib/storageAdapter";
import { createApiClient } from "@/lib/api";
import { StorageAdapterPageRepository } from "@/lib/pageRepository/StorageAdapterPageRepository";
import type { IPageRepository } from "@/lib/pageRepository";
import { syncLinksWithRepo } from "@/lib/syncWikiLinks";
import { getPageListPreview } from "@/lib/contentUtils";
import type { LinkType, Page, PageSummary } from "@/types/page";

// Local user ID for unauthenticated users
const LOCAL_USER_ID = "local-user";

const initialSyncRequestedForUser = new Set<string>();

export const pageKeys = {
  all: ["pages"] as const,
  lists: () => [...pageKeys.all, "list"] as const,
  list: (userId: string) => [...pageKeys.lists(), userId] as const,
  summaries: () => [...pageKeys.all, "summary"] as const,
  summary: (userId: string) => [...pageKeys.summaries(), userId] as const,
  details: () => [...pageKeys.all, "detail"] as const,
  detail: (userId: string, pageId: string) => [...pageKeys.details(), userId, pageId] as const,
  byTitles: (userId: string) => [...pageKeys.all, "byTitle", userId] as const,
  byTitle: (userId: string, title: string) => [...pageKeys.byTitles(userId), title.trim()] as const,
  search: (userId: string, query: string) => [...pageKeys.all, "search", userId, query] as const,
  searchShared: (query: string) => [...pageKeys.all, "searchShared", query] as const,
  ghostReferenced: (userId: string, linkText: string) =>
    [...pageKeys.all, "ghostReferenced", userId, linkText] as const,
};

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus());

  useEffect(() => {
    const unsubscribe = subscribeSyncStatus(setStatus);
    return unsubscribe;
  }, []);

  return status;
}

export function useSync() {
  const { getToken, userId, isSignedIn } = useAuth();
  const [isSyncing, setIsSyncing] = useState(false);
  const queryClient = useQueryClient();

  const sync = useCallback(async () => {
    if (!isSignedIn || !userId) return;

    setIsSyncing(true);
    try {
      // Manual sync: reset failure counter and force past the auto-retry guard
      resetSyncFailures();
      await runApiSync(userId, getToken, { force: true });
      queryClient.invalidateQueries({ queryKey: pageKeys.all });
    } catch (error) {
      console.error("Sync failed:", error);
    } finally {
      setIsSyncing(false);
    }
  }, [getToken, userId, isSignedIn, queryClient]);

  return { sync, isSyncing };
}

export function useRepository() {
  const { getToken, isSignedIn, userId, isLoaded } = useAuth();
  const queryClient = useQueryClient();
  const [isAdapterReady, setIsAdapterReady] = useState(false);
  const adapterRef = useRef<ReturnType<typeof createStorageAdapter> | null>(null);
  const apiRef = useRef<ReturnType<typeof createApiClient> | null>(null);

  const effectiveUserId = isSignedIn && userId ? userId : LOCAL_USER_ID;

  // Create adapter + api and initialize adapter for current user
  useEffect(() => {
    queueMicrotask(() => setIsAdapterReady(false));
    const adapter = createStorageAdapter();
    const api = createApiClient({ getToken });
    adapterRef.current = adapter;
    apiRef.current = api;
    adapter
      .initialize(effectiveUserId)
      .then(() => setIsAdapterReady(true))
      .catch((err) => {
        console.error("Failed to initialize storage adapter:", err);
        setIsAdapterReady(true);
      });
    return () => {
      // NOTE:
      // IndexedDBStorageAdapter currently keeps its DB handle at module scope.
      // Closing it from each hook instance cleanup can tear down active sync
      // running in another instance (e.g. StrictMode double-mount), causing:
      // "IndexedDBStorageAdapter: not initialized".
      // Keep the adapter alive and let initialize(userId) handle user switches.
      adapterRef.current = null;
      apiRef.current = null;
    };
  }, [effectiveUserId, getToken]);

  // Clear initial-sync flags when user signs out
  useEffect(() => {
    if (!isSignedIn) {
      initialSyncRequestedForUser.clear();
    }
  }, [isSignedIn]);

  // Initial sync for authenticated users (once per userId per session).
  // On failure the guard is NOT removed — this prevents infinite retry loops.
  // The user can manually retry via the SyncIndicator button.
  useEffect(() => {
    if (!isSignedIn || !userId || !isAdapterReady) return;
    if (initialSyncRequestedForUser.has(userId)) return;
    initialSyncRequestedForUser.add(userId);

    (async () => {
      try {
        await runApiSync(userId, getToken);
        // Refetch page list so UI shows data pulled into IndexedDB (avoids stuck loading/empty)
        queryClient.invalidateQueries({ queryKey: pageKeys.all });
      } catch (error) {
        console.error("Initial sync failed:", error);
        // Refetch so UI reflects current IndexedDB state (e.g. partial pull)
        queryClient.invalidateQueries({ queryKey: pageKeys.all });

        // NOTE: Do NOT delete from initialSyncRequestedForUser here on failure.
        // Removing the guard on failure can cause infinite retry loops
        // when the API is unreachable (CORS, network error, invalid JSON, etc.).
        // Manual retry via useSync() or page reload will re-attempt.
      }
    })();
  }, [isSignedIn, userId, isAdapterReady, getToken, queryClient]);

  const getRepository = useCallback(async (): Promise<IPageRepository> => {
    const adapter = adapterRef.current;
    const api = apiRef.current;
    if (!adapter || !api) throw new Error("Repository not ready");
    return new StorageAdapterPageRepository(adapter, api);
  }, []);

  return {
    getRepository,
    userId: effectiveUserId,
    isSignedIn: isSignedIn ?? false,
    isLoaded: isLoaded && isAdapterReady,
  };
}

export function usePages() {
  const { getRepository, userId, isLoaded } = useRepository();

  const query = useQuery({
    queryKey: pageKeys.list(userId),
    queryFn: async () => {
      const repo = await getRepository();
      return repo.getPages(userId);
    },
    enabled: isLoaded,
    staleTime: 1000 * 60, // 1 minute
  });

  return {
    ...query,
    isLoading: query.isLoading || !isLoaded,
    isRepositoryReady: isLoaded,
  };
}

type UsePagesSummaryOptions = {
  enabled?: boolean;
};

export function usePagesSummary(options?: UsePagesSummaryOptions) {
  const { getRepository, userId, isLoaded } = useRepository();
  const callerEnabled = options?.enabled ?? true;
  const isEnabled = callerEnabled && isLoaded;

  const query = useQuery({
    queryKey: pageKeys.summary(userId),
    queryFn: async () => {
      const repo = await getRepository();
      return repo.getPagesSummary(userId);
    },
    enabled: isEnabled,
    staleTime: 1000 * 60, // 1 minute
  });

  return {
    ...query,
    isLoading: callerEnabled && (query.isLoading || !isLoaded),
    isRepositoryReady: isLoaded,
  };
}

type UsePageOptions = {
  enabled?: boolean;
};

export function usePage(pageId: string, options?: UsePageOptions) {
  const { getRepository, userId, isLoaded } = useRepository();
  const isEnabled = (options?.enabled ?? true) && isLoaded && !!pageId;

  const query = useQuery({
    queryKey: pageKeys.detail(userId, pageId),
    queryFn: async () => {
      const repo = await getRepository();
      return repo.getPage(userId, pageId);
    },
    enabled: isEnabled,
  });

  return {
    ...query,
    isLoading: (options?.enabled ?? true) && (query.isLoading || !isLoaded),
    isRepositoryReady: isLoaded,
  };
}

/** IndexedDB はデフォルトノートのページしか持たない。他ノートの検索は useSearchSharedNotes か `GET /api/notes/:noteId/search` を使う(issue #718 / #1020)。 */
export function useSearchPages(query: string) {
  const { getRepository, userId, isLoaded } = useRepository();

  return useQuery({
    queryKey: pageKeys.search(userId, query),
    queryFn: async (): Promise<Page[]> => {
      if (!query.trim()) return [];
      try {
        const repo = await getRepository();
        const results = await repo.searchPages(userId, query);
        return results;
      } catch (error) {
        console.error("[searchPages] Failed", {
          query,
          error,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
    enabled: isLoaded && query.trim().length >= 3,
  });
}

/** デフォルトノートを含む参加ノート全体を返す。useSearchPages(ローカル)との重複は呼び出し側で page id により除く。 */
export function useSearchSharedNotes(query: string) {
  const { getToken, isSignedIn } = useAuth();

  return useQuery({
    queryKey: pageKeys.searchShared(query),
    queryFn: async () => {
      try {
        const api = createApiClient({ getToken });
        const result = await api.searchSharedNotes(query);
        return result;
      } catch (error) {
        console.error("[searchSharedNotes] Failed", {
          query,
          error,
          message: error instanceof Error ? error.message : String(error),
          status: (error as { status?: number }).status,
        });
        throw error;
      }
    },
    enabled: isSignedIn && query.trim().length >= 3,
    retry: false, // サーバーが 500 を返す場合リトライしない
  });
}

export function useCreatePage() {
  const { getRepository, userId } = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      title = "",
      content = "",
      sourceUrl,
      thumbnailUrl,
      thumbnailObjectId,
    }: {
      title?: string;
      content?: string;
      sourceUrl?: string | null;
      thumbnailUrl?: string | null;
      thumbnailObjectId?: string | null;
    }) => {
      const repo = await getRepository();
      return repo.createPage(userId, title, content, {
        sourceUrl: sourceUrl ?? undefined,
        thumbnailUrl: thumbnailUrl ?? undefined,
        thumbnailObjectId: thumbnailObjectId ?? undefined,
      });
    },
    onSuccess: (newPage) => {
      // Invalidate and refetch pages list
      queryClient.invalidateQueries({ queryKey: pageKeys.lists() });
      queryClient.invalidateQueries({ queryKey: pageKeys.summaries() });
      queryClient.invalidateQueries({ queryKey: pageKeys.byTitles(userId) });

      // 作成したページの detail キャッシュを即時設定（リンクから作成後すぐの遷移でタイトル・コンテンツが正しく表示されるようにする）
      queryClient.setQueryData<Page | null>(pageKeys.detail(userId, newPage.id), newPage);
      queryClient.setQueryData<Page | null>(
        pageKeys.byTitle(userId, newPage.title.trim()),
        newPage,
      );

      // Optimistically update the cache
      queryClient.setQueryData<Page[]>(pageKeys.list(userId), (old = []) => [newPage, ...old]);

      // Also update summary cache
      const newSummary: PageSummary = {
        id: newPage.id,
        ownerUserId: newPage.ownerUserId,
        noteId: newPage.noteId,
        title: newPage.title,
        contentPreview: newPage.contentPreview,
        thumbnailUrl: newPage.thumbnailUrl,
        sourceUrl: newPage.sourceUrl,
        createdAt: newPage.createdAt,
        updatedAt: newPage.updatedAt,
        isDeleted: newPage.isDeleted,
      };
      queryClient.setQueryData<PageSummary[]>(pageKeys.summary(userId), (old = []) => [
        newSummary,
        ...old,
      ]);
    },
  });
}

export function useUpdatePage() {
  const { getRepository, userId } = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      pageId,
      updates,
    }: {
      pageId: string;
      updates: Partial<Pick<Page, "title" | "content" | "thumbnailUrl" | "sourceUrl">>;
    }) => {
      const getCachedPage = (targetPageId: string): Page | PageSummary | null => {
        const detail = queryClient.getQueryData<Page | null>(pageKeys.detail(userId, targetPageId));
        if (detail) return detail;

        const list = queryClient.getQueryData<Page[]>(pageKeys.list(userId));
        if (list) {
          const found = list.find((page) => page.id === targetPageId);
          if (found) return found;
        }

        const summaries = queryClient.getQueryData<PageSummary[]>(pageKeys.summary(userId));
        if (summaries) {
          const found = summaries.find((page) => page.id === targetPageId);
          if (found) return found;
        }

        return null;
      };

      const existing = getCachedPage(pageId);
      const existingContent = existing && "content" in existing ? existing.content : undefined;

      const actualUpdates: Partial<Pick<Page, "title" | "content" | "thumbnailUrl" | "sourceUrl">> =
        {};

      if (updates.title !== undefined) {
        if (!existing || existing.title !== updates.title) {
          actualUpdates.title = updates.title;
        }
      }
      if (updates.content !== undefined) {
        if (existingContent === undefined || existingContent !== updates.content) {
          actualUpdates.content = updates.content;
        }
      }
      if (updates.thumbnailUrl !== undefined) {
        if (!existing || existing.thumbnailUrl !== updates.thumbnailUrl) {
          actualUpdates.thumbnailUrl = updates.thumbnailUrl;
        }
      }
      if (updates.sourceUrl !== undefined) {
        if (!existing || existing.sourceUrl !== updates.sourceUrl) {
          actualUpdates.sourceUrl = updates.sourceUrl;
        }
      }

      if (Object.keys(actualUpdates).length === 0) {
        return { pageId, updates: actualUpdates, skipped: true };
      }

      const repo = await getRepository();
      await repo.updatePage(userId, pageId, actualUpdates);
      return { pageId, updates: actualUpdates, skipped: false };
    },
    onSuccess: ({ pageId, updates, skipped }) => {
      if (skipped) return;
      const now = Date.now();
      const contentPreview =
        updates.content !== undefined ? getPageListPreview(updates.content) : undefined;

      // Update the specific page in cache
      queryClient.setQueryData<Page | null>(pageKeys.detail(userId, pageId), (old) =>
        old
          ? {
              ...old,
              ...updates,
              ...(contentPreview !== undefined ? { contentPreview } : {}),
              updatedAt: now,
            }
          : null,
      );

      // Update the page in the list cache
      queryClient.setQueryData<Page[]>(pageKeys.list(userId), (old = []) =>
        old.map((page) =>
          page.id === pageId
            ? {
                ...page,
                ...updates,
                ...(contentPreview !== undefined ? { contentPreview } : {}),
                updatedAt: now,
              }
            : page,
        ),
      );

      // Update the page in the summary cache (only title, thumbnailUrl, sourceUrl)
      const summaryUpdates: Partial<PageSummary> = { updatedAt: now };
      if (updates.title !== undefined) summaryUpdates.title = updates.title;
      if (updates.thumbnailUrl !== undefined) summaryUpdates.thumbnailUrl = updates.thumbnailUrl;
      if (updates.sourceUrl !== undefined) summaryUpdates.sourceUrl = updates.sourceUrl;
      if (contentPreview !== undefined) summaryUpdates.contentPreview = contentPreview;

      queryClient.setQueryData<PageSummary[]>(pageKeys.summary(userId), (old = []) =>
        old.map((page) => (page.id === pageId ? { ...page, ...summaryUpdates } : page)),
      );

      queryClient.invalidateQueries({ queryKey: pageKeys.byTitles(userId) });
    },
  });
}

export function useDeletePage() {
  const { getRepository, userId } = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (pageId: string) => {
      const repo = await getRepository();
      await repo.deletePage(userId, pageId);
      return pageId;
    },
    onSuccess: (pageId) => {
      // Remove from list cache
      queryClient.setQueryData<Page[]>(pageKeys.list(userId), (old = []) =>
        old.filter((page) => page.id !== pageId),
      );

      // Remove from summary cache
      queryClient.setQueryData<PageSummary[]>(pageKeys.summary(userId), (old = []) =>
        old.filter((page) => page.id !== pageId),
      );

      // Invalidate detail and byTitle caches
      queryClient.invalidateQueries({
        queryKey: pageKeys.detail(userId, pageId),
      });
      queryClient.invalidateQueries({ queryKey: pageKeys.byTitles(userId) });
    },
  });
}

export function usePageByTitle(title: string) {
  const { getRepository, userId, isLoaded } = useRepository();

  return useQuery({
    queryKey: pageKeys.byTitle(userId, title),
    queryFn: async () => {
      const normalized = title.trim();
      if (!normalized) return null;
      const repo = await getRepository();
      return repo.getPageByTitle(userId, normalized);
    },
    enabled: isLoaded && title.trim().length > 0,
  });
}

// --- Link hooks ---

export function useAddLink() {
  const { getRepository } = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ sourceId, targetId }: { sourceId: string; targetId: string }) => {
      const repo = await getRepository();
      await repo.addLink(sourceId, targetId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pageKeys.all });
    },
  });
}

export function useRemoveLink() {
  const { getRepository } = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ sourceId, targetId }: { sourceId: string; targetId: string }) => {
      const repo = await getRepository();
      await repo.removeLink(sourceId, targetId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pageKeys.all });
    },
  });
}

// --- Ghost Link hooks ---

/** linkType を渡さないと既定の "wiki" で引くため、タグの ghost 参照が常に referenced: false になる(issue #767 / PR #778)。 */
export function useCheckGhostLinkReferenced() {
  const { getRepository } = useRepository();

  const checkReferenced = useCallback(
    async (
      linkText: string,
      currentPageId?: string,
      linkType: LinkType = "wiki",
    ): Promise<boolean> => {
      try {
        const repo = await getRepository();
        const sources = await repo.getGhostLinkSources(linkText, linkType);
        // Referenced if at least one OTHER page has this ghost link
        const otherSources = currentPageId ? sources.filter((id) => id !== currentPageId) : sources;
        return otherSources.length > 0;
      } catch (error) {
        console.error("Error checking ghost link:", error);
        return false;
      }
    },
    [getRepository],
  );

  return { checkReferenced };
}

export function useGhostLinkReferenced(linkText: string) {
  const { getRepository, userId, isLoaded } = useRepository();
  const normalized = linkText.trim();

  return useQuery({
    queryKey: pageKeys.ghostReferenced(userId, normalized),
    queryFn: async (): Promise<boolean> => {
      const repo = await getRepository();
      const sources = await repo.getGhostLinkSources(normalized, "wiki");
      return sources.length > 0;
    },
    enabled: isLoaded && normalized.length > 0,
  });
}

export function useCheckDuplicateTitle() {
  const { getRepository, userId, isLoaded } = useRepository();

  const checkDuplicate = useCallback(
    async (title: string, excludePageId?: string): Promise<Page | null> => {
      if (!isLoaded || !title.trim()) return null;
      try {
        const repo = await getRepository();
        return await repo.checkDuplicateTitle(userId, title, excludePageId);
      } catch (error) {
        console.error("Error checking duplicate title:", error);
        return null;
      }
    },
    [getRepository, userId, isLoaded],
  );

  return { checkDuplicate, isLoaded };
}

export function useAddGhostLink() {
  const { getRepository } = useRepository();

  return useMutation({
    mutationFn: async ({ linkText, sourcePageId }: { linkText: string; sourcePageId: string }) => {
      const repo = await getRepository();
      await repo.addGhostLink(linkText, sourcePageId);
    },
  });
}

export function usePromoteGhostLink() {
  const { getRepository, userId } = useRepository();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (linkText: string) => {
      const repo = await getRepository();
      return repo.promoteGhostLink(userId, linkText);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: pageKeys.all });
    },
  });
}

/** pageNoteId が文字列のときは、リポジトリが他ノートのページを持たないため notePages を呼び出し側が渡す必要がある。 */
export type UseSyncWikiLinksOptions = {
  pageNoteId?: string | null;
  notePages?: Array<Pick<PageSummary, "id" | "title">>;
};

export function useSyncWikiLinks(options: UseSyncWikiLinksOptions = {}) {
  const { getRepository, userId } = useRepository();
  const pageNoteId = options.pageNoteId ?? null;
  const notePages = options.notePages;

  const syncLinks = useCallback(
    async (
      sourcePageId: string,
      wikiLinks: Array<{ title: string; exists: boolean }>,
    ): Promise<void> => {
      const repo = await getRepository();
      await syncLinksWithRepo(repo, userId, sourcePageId, wikiLinks, {
        pageNoteId,
        notePages,
        linkType: "wiki",
      });
    },
    [getRepository, userId, pageNoteId, notePages],
  );

  const syncTags = useCallback(
    async (sourcePageId: string, tags: Array<{ name: string }>): Promise<void> => {
      const repo = await getRepository();
      // tag の `name` は WikiLink の `title` に等価なので同じ resolver に流す。
      // The tag name is title-equivalent for resolution purposes.
      const asLinks = tags.map((t) => ({ title: t.name, exists: false }));
      await syncLinksWithRepo(repo, userId, sourcePageId, asLinks, {
        pageNoteId,
        notePages,
        linkType: "tag",
      });
    },
    [getRepository, userId, pageNoteId, notePages],
  );

  return { syncLinks, syncTags };
}

export type UseWikiLinkExistsCheckerOptions = {
  pageNoteId?: string | null;
  notePages?: Array<Pick<PageSummary, "id" | "title">>;
};

export function useWikiLinkExistsChecker(options: UseWikiLinkExistsCheckerOptions = {}) {
  const { getRepository, userId, isLoaded } = useRepository();
  const pageNoteId = options.pageNoteId ?? null;
  const notePages = options.notePages;

  const checkExistence = useCallback(
    async (
      titles: string[],
      currentPageId?: string,
    ): Promise<{
      pageTitles: Set<string>;
      referencedTitles: Set<string>;
      /** 同名ページが複数あるときは最後に出現したページの id が残る(Map の上書き)。 */
      pageTitleToId: Map<string, string>;
    }> => {
      if (!isLoaded || titles.length === 0) {
        return {
          pageTitles: new Set(),
          referencedTitles: new Set(),
          pageTitleToId: new Map(),
        };
      }

      const repo = await getRepository();

      // スコープに応じて候補ソースを切り替える（Issue #713 Phase 4）。
      // ノートスコープで `notePages` が未到着のときは空集合で返し、誤って
      // 「存在しない」と判定して WikiLink を壊さないようにする。
      //
      // Select the candidate source based on scope (issue #713 Phase 4).
      // If note-scope candidates have not loaded yet, return empty sets so
      // we do not mis-classify valid same-note links as missing on this pass.
      const sourcePages = pageNoteId !== null ? notePages : await repo.getPagesSummary(userId);
      if (pageNoteId !== null && sourcePages === undefined) {
        return {
          pageTitles: new Set(),
          referencedTitles: new Set(),
          pageTitleToId: new Map(),
        };
      }

      // 単一ループで `pageTitles` と `pageTitleToId` を構築する。`.map()` で
      // Set を作ってから別ループで Map を埋める旧実装は冗長で、データに対する
      // 走査が 2 回発生していた（Gemini レビュー指摘）。
      // Single pass populates both `pageTitles` and `pageTitleToId`. The
      // earlier shape used `.map()` to seed the Set and a separate loop for
      // the Map, walking the same data twice (Gemini review feedback).
      const pageTitles = new Set<string>();
      const pageTitleToId = new Map<string, string>();
      for (const p of sourcePages ?? []) {
        const normalized = p.title.toLowerCase().trim();
        pageTitles.add(normalized);
        pageTitleToId.set(normalized, p.id);
      }

      // Get ghost links to check referenced status. ノートスコープのゴースト
      // リンク追跡は未整備（backend 側の管轄）のため、v1 では個人ゴーストのみ
      // を参照する。Note-scope ghost links are handled by the server for now;
      // only personal ghost links contribute to `referencedTitles` in v1.
      // TODO(issue #713 Phase 5+): クライアント側でもノートスコープのゴースト
      // リンクを扱えるようにする（検索・MCP の整備と合わせて別 issue で対応）。
      // TODO(issue #713 Phase 5+): surface note-scope ghost links on the
      // client (tracked with the search / MCP scoping work in a follow-up).
      const ghostLinks = pageNoteId === null ? await repo.getGhostLinks(userId) : [];
      const referencedTitles = new Set<string>();

      // Group ghost links by link_text
      const ghostLinksByText = new Map<string, string[]>();
      for (const gl of ghostLinks) {
        const normalized = gl.linkText.toLowerCase().trim();
        const sources = ghostLinksByText.get(normalized) || [];
        sources.push(gl.sourcePageId);
        ghostLinksByText.set(normalized, sources);
      }

      // A title is "referenced" if it appears in ghost_links from OTHER pages
      for (const title of titles) {
        const normalized = title.toLowerCase().trim();
        const sources = ghostLinksByText.get(normalized) || [];
        const otherSources = currentPageId ? sources.filter((id) => id !== currentPageId) : sources;
        if (otherSources.length > 0) {
          referencedTitles.add(normalized);
        }
      }

      return { pageTitles, referencedTitles, pageTitleToId };
    },
    [getRepository, userId, isLoaded, pageNoteId, notePages],
  );

  return { checkExistence, isLoaded };
}
