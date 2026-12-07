/**
 * 真の情報源はサーバー側の `user_onboarding_status`。ここはセットアップ完了フラグだけを localStorage にキャッシュする。
 * キーはユーザー ID で名前空間化する(共用端末で別ユーザーのフラグが漏れないようにするため)。
 */

const STORAGE_PREFIX = "zedi-onboarding-cache";
const LEGACY_GLOBAL_KEY = "zedi-onboarding-cache";
const PRE_V2_LEGACY_KEY = "zedi-onboarding";

interface OnboardingCache {
  hasCompletedSetupWizard: boolean;
}

const DEFAULT_CACHE: OnboardingCache = {
  hasCompletedSetupWizard: false,
};

function keyFor(userId: string | null | undefined): string | null {
  if (!userId) return null;
  return `${STORAGE_PREFIX}:${userId}`;
}

/** キー名変更後に、ログイン済みの既存ユーザーがウィザードをやり直させられないための互換経路。 */
function readLegacyCompletion(): boolean {
  for (const legacyKey of [LEGACY_GLOBAL_KEY, PRE_V2_LEGACY_KEY]) {
    try {
      const stored = localStorage.getItem(legacyKey);
      if (!stored) continue;
      const parsed = JSON.parse(stored) as { hasCompletedSetupWizard?: unknown };
      if (parsed?.hasCompletedSetupWizard === true) return true;
    } catch {
      // ignore malformed legacy entries
    }
  }
  return false;
}

export function getOnboardingCache(userId: string | null | undefined): OnboardingCache {
  const key = keyFor(userId);
  if (!key) return DEFAULT_CACHE;
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<OnboardingCache>;
      return {
        hasCompletedSetupWizard: parsed.hasCompletedSetupWizard === true,
      };
    }
  } catch (error) {
    console.warn("[onboardingState] Failed to read cache:", error);
    return DEFAULT_CACHE;
  }
  // 新キーに値が無いので旧キーを覗く（互換レイヤー）。マイグレーション完了後に
  // 旧キーを掃除し、次回以降はファストパスで完結させる。
  // setOnboardingCache は getOnboardingCache を呼び出して merge するため、ここで
  // 使うと無限再帰になる（新キーが無く、旧キーも生きているため毎回 fallback に
  // 戻ってきてしまう）。直接 localStorage.setItem で書くことで循環を断つ。
  //
  // Fall back to the legacy keys (compat layer) and promote the flag to the
  // per-user key. Write directly to `localStorage` instead of going through
  // `setOnboardingCache` — that path re-enters this function to merge the
  // current value and would recurse forever while the legacy keys are still
  // present.
  if (readLegacyCompletion()) {
    try {
      localStorage.setItem(key, JSON.stringify({ hasCompletedSetupWizard: true }));
      localStorage.removeItem(LEGACY_GLOBAL_KEY);
      localStorage.removeItem(PRE_V2_LEGACY_KEY);
    } catch {
      // Non-critical: legacy entries will be cleaned up on a later run.
    }
    return { hasCompletedSetupWizard: true };
  }
  return DEFAULT_CACHE;
}

export function setOnboardingCache(
  userId: string | null | undefined,
  patch: Partial<OnboardingCache>,
): void {
  const key = keyFor(userId);
  if (!key) return;
  try {
    const current = getOnboardingCache(userId);
    const next = { ...current, ...patch };
    localStorage.setItem(key, JSON.stringify(next));
  } catch (error) {
    console.warn("[onboardingState] Failed to persist cache:", error);
  }
}

export function markSetupWizardCompletedCache(userId: string | null | undefined): void {
  setOnboardingCache(userId, { hasCompletedSetupWizard: true });
}

export function clearOnboardingCache(userId: string | null | undefined): void {
  try {
    const key = keyFor(userId);
    if (key) localStorage.removeItem(key);
    localStorage.removeItem(LEGACY_GLOBAL_KEY);
    localStorage.removeItem(PRE_V2_LEGACY_KEY);
  } catch (error) {
    console.warn("[onboardingState] Failed to clear cache:", error);
  }
}

export function clearLegacyOnboardingCaches(): void {
  try {
    localStorage.removeItem(LEGACY_GLOBAL_KEY);
    localStorage.removeItem(PRE_V2_LEGACY_KEY);
  } catch (error) {
    console.warn("[onboardingState] Failed to clear legacy caches:", error);
  }
}
