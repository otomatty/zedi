import { useMemo } from "react";
import { usePagesSummary } from "@/hooks/pages/usePageQueries";
import { useNoteTitleIndex } from "@/hooks/notes/useNoteQueries";
import type { PageSummary } from "@/types/page";

/**
 * `pageNoteId === null` はローカル（デフォルトノート）のページのみ、そうでなければそのノートのページのみ。
 * ノートを跨いだ参照は非対応（#713 Phase 4 / #1020）。
 */
export interface WikiLinkCandidatesResult {
  pages: Array<Pick<PageSummary, "id" | "title" | "isDeleted">>;
  isLoading: boolean;
}

export function useWikiLinkCandidates(
  pageNoteId: string | null | undefined,
): WikiLinkCandidatesResult {
  const noteId = pageNoteId ?? null;
  // ノートスコープではローカル（IndexedDB）ページを取りに行かない（不要な
  // アクセスを避ける）。`enabled` は react-query で queryFn を抑止する。
  // In note scope, skip the local pages lookup to avoid unnecessary
  // IndexedDB access; `enabled` suppresses the react-query queryFn.
  const personal = usePagesSummary({ enabled: noteId === null });
  // issue #860 Phase 6: ノートスコープではタイトル文字列だけ使うため、
  // `useNoteTitleIndex` の最小 payload で十分（preview / thumbnail を取らない）。
  //
  // Issue #860 Phase 6: in note scope only the titles are read, so the
  // `useNoteTitleIndex` minimal payload is enough — no preview / thumbnail
  // needs to be transferred for the suggestion UI.
  const noteTitles = useNoteTitleIndex(noteId ?? "", { enabled: Boolean(noteId) });

  return useMemo<WikiLinkCandidatesResult>(() => {
    if (noteId) {
      const data = noteTitles.data ?? [];
      return {
        pages: data.map((p) => ({ id: p.id, title: p.title, isDeleted: p.isDeleted })),
        isLoading: noteTitles.isLoading,
      };
    }
    const data = personal.data ?? [];
    return {
      pages: data.map((p) => ({ id: p.id, title: p.title, isDeleted: p.isDeleted })),
      isLoading: personal.isLoading,
    };
  }, [noteId, personal.data, personal.isLoading, noteTitles.data, noteTitles.isLoading]);
}
