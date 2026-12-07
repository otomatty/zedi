/** Google のサインイン直後は未確認で、10 分だけ登録・確認に使える。 */

export const UNVERIFIED_SESSION_TTL_MS = 10 * 60_000;

export type SecondFactorState = "verified" | "pending" | "expired";

/** `secondFactorAt` は D1 では Date、Cookie キャッシュでは ISO 文字列。ここでは有無だけを見る。 */
export function secondFactorState(
  session: { createdAt: Date; secondFactorAt?: Date | string | null },
  nowMs: number,
): SecondFactorState {
  if (session.secondFactorAt) return "verified";
  return nowMs - session.createdAt.getTime() < UNVERIFIED_SESSION_TTL_MS ? "pending" : "expired";
}

/** 2 段階目を一度通った攻撃者が裏口を足し続けないよう、確認方法の追加はこの時間内に限る。 */
export const RECENT_SECOND_FACTOR_MS = 5 * 60_000;

/** `secondFactorAt` はミリ秒。 */
export function recentlyVerified(secondFactorAt: number | null, nowMs: number): boolean {
  return secondFactorAt !== null && nowMs - secondFactorAt < RECENT_SECOND_FACTOR_MS;
}
