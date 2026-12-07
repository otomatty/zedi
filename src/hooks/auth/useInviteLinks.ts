import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createApiClient } from "@/lib/api";
import type {
  CreateInviteLinkBody,
  InviteLinkPreviewResponse,
  InviteLinkRedeemResponse,
  InviteLinkRow,
} from "@/lib/api/types";

export const inviteLinkKeys = {
  all: ["invite-links"] as const,
  preview: (token: string) => [...inviteLinkKeys.all, "preview", token] as const,
  listByNote: (noteId: string) => [...inviteLinkKeys.all, "note", noteId] as const,
};

export function useInviteLinkPreview(token: string) {
  const api = createApiClient();
  return useQuery<InviteLinkPreviewResponse>({
    queryKey: inviteLinkKeys.preview(token),
    queryFn: () => api.getInviteLinkPreview(token),
    enabled: !!token,
    retry: false,
    staleTime: 1000 * 30,
  });
}

export function useRedeemInviteLink() {
  const api = createApiClient();
  return useMutation<InviteLinkRedeemResponse, Error, { token: string }>({
    mutationFn: ({ token }) => api.redeemInviteLink(token),
  });
}

export function useInviteLinksForNote(noteId: string) {
  const api = createApiClient();
  return useQuery<InviteLinkRow[]>({
    queryKey: inviteLinkKeys.listByNote(noteId),
    queryFn: () => api.listInviteLinks(noteId),
    enabled: !!noteId,
  });
}

export function useCreateInviteLink(noteId: string) {
  const api = createApiClient();
  const qc = useQueryClient();
  return useMutation<InviteLinkRow, Error, CreateInviteLinkBody>({
    mutationFn: (body) => api.createInviteLink(noteId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: inviteLinkKeys.listByNote(noteId) });
    },
  });
}

export function useRevokeInviteLink(noteId: string) {
  const api = createApiClient();
  const qc = useQueryClient();
  return useMutation<{ revoked: true; revokedAt: string }, Error, { linkId: string }>({
    mutationFn: ({ linkId }) => api.revokeInviteLink(noteId, linkId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: inviteLinkKeys.listByNote(noteId) });
    },
  });
}
