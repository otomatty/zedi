/** Token lifetime in seconds. / 通行証の有効期間（秒）。 */
export const TOKEN_MAX_AGE = 30 * 24 * 60 * 60;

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

/**
 * Issue a 30-day pass signed with the current secret. Both timestamps are in UNIX seconds.
 * 現在の合言葉で、30 日間有効な通行証を発行する。時刻は UNIX 秒で扱う。
 */
export async function issueToken(secret: string, now: number): Promise<string> {
  const expires = Math.floor(now) + TOKEN_MAX_AGE;
  const key = await hmacKey(secret, "sign");
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(messagePrefix + expires));
  return `${expires}.${encodeSignature(new Uint8Array(signature))}`;
}

/**
 * Verify the pass format, expiry in UNIX seconds, and HMAC.
 * 通行証の形式、UNIX 秒の有効期限、HMAC を検証する。
 */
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

/**
 * Compare fixed-length digests without stopping at the first differing byte.
 * 固定長のダイジェストを、最初に異なるバイトで打ち切らずに照合する。
 */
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
