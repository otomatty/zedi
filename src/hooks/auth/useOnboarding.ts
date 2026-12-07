import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/hooks/auth/useAuth";
import { createApiClient } from "@/lib/api";
import {
  clearOnboardingCache,
  getOnboardingCache,
  markSetupWizardCompletedCache,
  setOnboardingCache,
} from "@/lib/onboardingState";

export interface OnboardingStatus {
  hasCompletedSetupWizard: boolean;
  welcomePageId: string | null;
}

// サーバー側 `user_onboarding_status` が正。localStorage キャッシュは即時のルーティング用で、共用端末で別アカウントのフラグを継承しないようユーザー ID で名前空間化する。
export function useOnboarding() {
  const { isSignedIn, userId } = useAuth();
  const apiClient = useMemo(() => createApiClient(), []);
  // getOnboardingCache が旧キーからのマイグレーションも担当するので
  // ここでは何もせずそのまま初期値として使う。
  // getOnboardingCache handles migration from legacy keys internally, so we
  // simply use its return value as the initial state.
  const [cache, setCache] = useState(() => getOnboardingCache(userId));
  const [welcomePageId, setWelcomePageId] = useState<string | null>(null);
  // React 公式推奨の「前の prop を state に保存して比較する」パターンで、
  // userId が切り替わったら cache / welcomePageId をリセットする（useEffect
  // 内の setState は cascading render を招くので避ける）。
  // Canonical React pattern for resetting state when a prop changes: track the
  // previous identifier in state and re-sync during render. Avoids the
  // setState-inside-useEffect anti-pattern.
  const [trackedUserId, setTrackedUserId] = useState<string | null | undefined>(userId);
  if (trackedUserId !== userId) {
    setTrackedUserId(userId);
    setCache(getOnboardingCache(userId));
    setWelcomePageId(null);
  }

  const needsSetupWizard = isSignedIn && !cache.hasCompletedSetupWizard;

  useEffect(() => {
    if (!isSignedIn || !userId) return;
    let cancelled = false;
    (async () => {
      try {
        const status = await apiClient.getOnboardingStatus();
        if (cancelled) return;
        const completed = status.setup_completed_at !== null;
        // 現在のキャッシュは直接読んで比較する（依存には含めない）。含めてしまうと
        // 自分が setCache した値で effect が再実行されて二重リクエストになる。
        // Read the current cache directly instead of closing over it — including
        // `cache.hasCompletedSetupWizard` in the dependency list would rerun this
        // effect after our own setCache and trigger a wasted second fetch.
        const cached = getOnboardingCache(userId).hasCompletedSetupWizard;
        if (completed !== cached) {
          setOnboardingCache(userId, { hasCompletedSetupWizard: completed });
          setCache({ hasCompletedSetupWizard: completed });
        }
        setWelcomePageId(status.welcome_page_id);
      } catch (error) {
        // ネットワーク失敗時はキャッシュ値を維持する。サインイン済みユーザーに
        // 対し誤ってウィザードを何度も見せないため、API エラーは握りつぶす。
        // On network failure, keep the cache; errors are logged only so we
        // don't incorrectly re-trigger the wizard for returning users.
        console.warn("[useOnboarding] failed to fetch status:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiClient, isSignedIn, userId]);

  const completeSetupWizard = useCallback(
    async (input: { displayName: string; avatarUrl?: string | null; locale: "ja" | "en" }) => {
      const response = await apiClient.completeOnboarding({
        display_name: input.displayName,
        avatar_url: input.avatarUrl ?? null,
        locale: input.locale,
      });
      markSetupWizardCompletedCache(userId);
      setCache({ hasCompletedSetupWizard: true });
      setWelcomePageId(response.welcome_page_id);
      return response;
    },
    [apiClient, userId],
  );

  const resetLocalCache = useCallback(() => {
    clearOnboardingCache(userId);
    setCache({ hasCompletedSetupWizard: false });
    setWelcomePageId(null);
  }, [userId]);

  const status: OnboardingStatus = {
    hasCompletedSetupWizard: cache.hasCompletedSetupWizard,
    welcomePageId,
  };

  return {
    status,
    needsSetupWizard,
    completeSetupWizard,
    resetLocalCache,
  };
}
