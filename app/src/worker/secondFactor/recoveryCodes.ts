/** 登録時に一度だけ表示し、ハッシュだけを保存する。16 文字(80 ビット)なので素の SHA-256 で保存してよい。 */

export const RECOVERY_CODE_COUNT = 10;

// Crockford Base32: digits and letters without I, L, O and U.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 16;

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
    const chars = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
    return [0, 4, 8, 12].map((start) => chars.slice(start, start + 4)).join("-");
  });
}

/** 大文字小文字・空白・ハイフンは無視し、I と L は 1、O は 0 と読む。 */
function normalize(typed: string): string | null {
  const chars = typed
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
  return chars.length === LENGTH && [...chars].every((c) => ALPHABET.includes(c)) ? chars : null;
}

/** 入力の書き方によらず同じハッシュになる。 */
export async function hashRecoveryCode(typed: string): Promise<string | null> {
  const code = normalize(typed);
  if (!code) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
