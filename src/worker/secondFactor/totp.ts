import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";

/** RFC 6238 の一般的な既定値(SHA-1、6 桁、30 秒)。どのステップで一致したかを返し、使用済みのコードを拒めるようにする。 */

const PERIOD_MS = 30_000;
const DIGITS = 6;
/** 時計のずれのため、前後 1 ステップまで受け付ける。 */
const WINDOW = 1;

export const totpStep = (nowMs: number): number => Math.floor(nowMs / PERIOD_MS);

export function generateTotpSecret(): string {
  return base32.encode(crypto.getRandomValues(new Uint8Array(20)), { padding: false });
}

export function totpCode(secret: string, step: number): Promise<string> {
  return createOTP(base32.decode(secret), { digits: DIGITS }).hotp(step);
}

function sameCode(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** 空白は無視し、ASCII の 6 桁以外は拒む。 */
export async function matchTotp(
  secret: string,
  code: string,
  nowMs: number,
): Promise<number | null> {
  const digits = code.replace(/\s+/g, "");
  if (!/^[0-9]{6}$/.test(digits)) return null;
  const current = totpStep(nowMs);
  let matched: number | null = null;
  for (let step = current - WINDOW; step <= current + WINDOW; step++) {
    if (sameCode(digits, await totpCode(secret, step))) matched ??= step;
  }
  return matched;
}

export function totpUri({
  secret,
  account,
  issuer,
}: {
  secret: string;
  account: string;
  issuer: string;
}): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(PERIOD_MS / 1000),
  });
  return `otpauth://totp/${label}?${params}`;
}
