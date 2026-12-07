import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAuth } from "@/hooks/auth/useAuth";
import {
  createFreeSubscriptionState,
  fetchSubscription,
  type SubscriptionState,
} from "@/lib/subscriptionService";

export const subscriptionQueryKey = ["subscription"] as const;

export interface UseSubscriptionResult {
  plan: SubscriptionState["plan"];
  status: string;
  billingInterval: SubscriptionState["billingInterval"];
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  externalId: string | null;
  isProUser: boolean;
  isCanceled: boolean;
  usage: SubscriptionState["usage"];
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
  invalidate: () => Promise<void>;
}

export function useSubscription(): UseSubscriptionResult {
  const { isSignedIn, userId } = useAuth();
  const queryClient = useQueryClient();
  const scopedQueryKey = [...subscriptionQueryKey, userId ?? null] as const;
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: scopedQueryKey,
    queryFn: fetchSubscription,
    enabled: isSignedIn === true && Boolean(userId),
    staleTime: 60 * 1000, // 1 minute
    refetchOnWindowFocus: true, // ポータル/チェックアウトから戻ったときに表示を更新
  });

  const state: SubscriptionState = isSignedIn
    ? (data ?? createFreeSubscriptionState())
    : createFreeSubscriptionState();
  const isProUser =
    state.plan === "pro" && (state.status === "active" || state.status === "trialing");
  const isCanceled = state.plan === "pro" && state.status === "canceled";

  // Invalidating by the base key matches every scoped variant via React
  // Query's prefix semantics, so mutations don't need to know which user they
  // touched to force a refetch.
  // 基本キーで invalidate すると React Query の前方一致セマンティクスで
  // 全ユーザースコープのキャッシュにマッチするので、呼び出し側が userId を
  // 知らなくても再取得を強制できる。
  const invalidate = useCallback(
    () => queryClient.invalidateQueries({ queryKey: subscriptionQueryKey }),
    [queryClient],
  );

  return {
    plan: state.plan,
    status: state.status,
    billingInterval: state.billingInterval,
    currentPeriodStart: state.currentPeriodStart,
    currentPeriodEnd: state.currentPeriodEnd,
    externalId: state.externalId,
    isProUser,
    isCanceled,
    usage: state.usage,
    isLoading: isSignedIn ? isLoading : false,
    error: error instanceof Error ? error : null,
    refetch,
    invalidate,
  };
}
