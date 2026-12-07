import { openSecret, sealSecret } from "./secretBox";

/** ミリ秒。コードを保存する時間。 */
export const OFFER_TTL_MS = 10 * 60_000;

export interface RecoveryOffer {
  batch: string;
  hashes: string[];
}

interface Sealed {
  u: string;
  s: string;
  b: string;
  h: string[];
  e: number;
}

const isSealed = (value: unknown): value is Sealed => {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.u === "string" &&
    typeof v.s === "string" &&
    typeof v.b === "string" &&
    typeof v.e === "number" &&
    Array.isArray(v.h) &&
    v.h.every((hash) => typeof hash === "string")
  );
};

/** 何も保存しない。提案はコードとともにブラウザへ渡し、保存後に戻してもらうので、どちらの応答が失われてもコードは失われない。 */
export async function sealOffer(
  authSecret: string,
  offer: RecoveryOffer & { userId: string; sessionId: string; now: number },
): Promise<string> {
  const payload: Sealed = {
    u: offer.userId,
    s: offer.sessionId,
    b: offer.batch,
    h: offer.hashes,
    e: offer.now + OFFER_TTL_MS,
  };
  return sealSecret(authSecret, JSON.stringify(payload), "recovery-code-offer");
}

/** 頼んだセッション以外・期限切れ・改ざんは null。 */
export async function openOffer(
  authSecret: string,
  sealed: string,
  expected: { userId: string; sessionId: string; now: number },
): Promise<RecoveryOffer | null> {
  const json = await openSecret(authSecret, sealed, "recovery-code-offer");
  if (json === null) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isSealed(payload)) return null;
  if (payload.u !== expected.userId || payload.s !== expected.sessionId) return null;
  if (expected.now >= payload.e) return null;
  return { batch: payload.b, hashes: payload.h };
}
