import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useNoteApi } from "@/hooks/notes/useNoteQueries";
import type { PagePublicContentResponse } from "@/lib/api/types";

/** NotePagePublicView と NotePageReadOnly が同じクエリキーを共有し、表示本文と export 内容がずれないようにする(PR #893)。 */
export function usePagePublicContent(pageId: string): UseQueryResult<PagePublicContentResponse> {
  const { api } = useNoteApi();
  return useQuery({
    queryKey: ["page-public-content", pageId],
    queryFn: () => api.getPagePublicContent(pageId),
    enabled: Boolean(pageId),
    staleTime: 1000 * 60,
  });
}
