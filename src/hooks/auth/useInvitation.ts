import { useQuery, useMutation } from "@tanstack/react-query";
import { createApiClient } from "@/lib/api";
import type {
  InvitationInfoResponse,
  AcceptInvitationResponse,
  SendInvitationEmailLinkResponse,
} from "@/lib/api/types";

export const invitationKeys = {
  all: ["invitation"] as const,
  detail: (token: string) => [...invitationKeys.all, token] as const,
};

export function useInvitation(token: string) {
  const api = createApiClient();

  return useQuery<InvitationInfoResponse>({
    queryKey: invitationKeys.detail(token),
    queryFn: () => api.getInvitation(token),
    enabled: !!token,
    retry: false,
    staleTime: 1000 * 60 * 5,
  });
}

export function useAcceptInvitation() {
  const api = createApiClient();

  return useMutation<AcceptInvitationResponse, Error, { token: string }>({
    mutationFn: ({ token }) => api.acceptInvitation(token),
  });
}

export function useSendInvitationEmailLink() {
  const api = createApiClient();

  return useMutation<SendInvitationEmailLinkResponse, Error, { token: string }>({
    mutationFn: ({ token }) => api.sendInvitationEmailLink(token),
  });
}
