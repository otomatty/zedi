import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createApiClient } from "@/lib/api";
import type { CreateDomainAccessBody, DomainAccessRow } from "@/lib/api/types";

export const domainAccessKeys = {
  all: ["domain-access"] as const,
  listByNote: (noteId: string) => [...domainAccessKeys.all, "note", noteId] as const,
};

export function useDomainAccessForNote(noteId: string, enabled = true) {
  const api = createApiClient();
  return useQuery<DomainAccessRow[]>({
    queryKey: domainAccessKeys.listByNote(noteId),
    queryFn: () => api.listDomainAccess(noteId),
    enabled: enabled && !!noteId,
  });
}

// フリーメールのドメインはサーバーが 400 で拒否する。
export function useCreateDomainAccess(noteId: string) {
  const api = createApiClient();
  const qc = useQueryClient();
  return useMutation<DomainAccessRow, Error, CreateDomainAccessBody>({
    mutationFn: (body) => api.createDomainAccess(noteId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: domainAccessKeys.listByNote(noteId) });
    },
  });
}

export function useDeleteDomainAccess(noteId: string) {
  const api = createApiClient();
  const qc = useQueryClient();
  return useMutation<{ removed: true; id: string }, Error, { accessId: string }>({
    mutationFn: ({ accessId }) => api.deleteDomainAccess(noteId, accessId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: domainAccessKeys.listByNote(noteId) });
    },
  });
}
