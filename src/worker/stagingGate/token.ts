import { STAGING_GATE_MAX_AGE_DAYS } from "../../shared/stagingGate";

/** 秒。 */
export const TOKEN_MAX_AGE = STAGING_GATE_MAX_AGE_DAYS * 24 * 60 * 60;

const encoder = new TextEncoder();
const messagePrefix = "zedi-staging-gate:v1:";

function hmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

function encodeSignature(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** 時刻は UNIX 秒。 */
export async function issueToken(secret: string, now: number): Promise<string> {
  const expires = Math.floor(now) + TOKEN_MAX_AGE;
  const key = await hmacKey(secret, "sign");
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(messagePrefix + expires));
  return `${expires}.${encodeSignature(new Uint8Array(signature))}`;
}

export async function verifyToken(token: string, secret: string, now: number): Promise<boolean> {
  const match = /^([1-9][0-9]*)\.([A-Za-z0-9_-]{43})$/.exec(token);
  const expiry = match?.[1];
  const signature = match?.[2];
  if (!expiry || !signature) return false;
  const expires = Number(expiry);
  if (!Number.isSafeInteger(expires) || expires <= now) return false;

  const bytes = Uint8Array.from(atob(signature.replaceAll("-", "+").replaceAll("_", "/")), (char) =>
    char.charCodeAt(0),
  );
  if (encodeSignature(bytes) !== signature) return false;

  const key = await hmacKey(secret, "verify");
  return crypto.subtle.verify("HMAC", key, bytes, encoder.encode(messagePrefix + expiry));
}

/** 最初に異なるバイトで打ち切らない(タイミング攻撃対策)。 */
export async function matchesPassphrase(candidate: string, secret: string): Promise<boolean> {
  const [actual, expected] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(secret)),
  ]);
  const actualBytes = new DataView(actual);
  const expectedBytes = new DataView(expected);
  let difference = 0;
  for (let offset = 0; offset < actualBytes.byteLength; offset += 4) {
    difference |= actualBytes.getUint32(offset) ^ expectedBytes.getUint32(offset);
  }
  return difference === 0;
}
