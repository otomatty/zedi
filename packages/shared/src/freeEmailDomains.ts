/**
 * ドメイン招待は閉じた組織向けなので、誰でも取得できるフリーメールを許可すると `unlisted` と
 * 区別がつかなくなる。エントリは小文字で、個人が誰でも登録できるサービスに限る。
 */
export const FREE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  // Google
  "gmail.com",
  "googlemail.com",
  // Microsoft
  "outlook.com",
  "outlook.jp",
  "hotmail.com",
  "hotmail.co.jp",
  "live.com",
  "live.jp",
  "msn.com",
  // Yahoo
  "yahoo.com",
  "yahoo.co.jp",
  "ymail.com",
  // Apple
  "icloud.com",
  "me.com",
  "mac.com",
  // Other major free webmail
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "zoho.com",
  "yandex.com",
  "yandex.ru",
  // Japanese carriers / ISP free tiers
  "docomo.ne.jp",
  "ezweb.ne.jp",
  "softbank.ne.jp",
  "i.softbank.jp",
  "ybb.ne.jp",
  "nifty.com",
  "so-net.ne.jp",
  "biglobe.ne.jp",
  "ocn.ne.jp",
  // Disposable / throwaway (representative)
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "trashmail.com",
]);

export type DomainValidationError =
  | { kind: "empty" }
  | { kind: "invalid_format" }
  | { kind: "free_email"; domain: string };

export type DomainValidationResult =
  | { ok: true; domain: string }
  | { ok: false; error: DomainValidationError };

/**
 * IDN / punycode は未対応。ラベルは英数字とハイフンで 1〜63 文字、全体は 1〜253 文字、
 * TLD はアルファベット 2 文字以上。
 */
export const DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

export function normalizeDomainInput(raw: unknown): DomainValidationResult {
  if (typeof raw !== "string") {
    return { ok: false, error: { kind: "empty" } };
  }
  let value = raw.trim().toLowerCase();
  if (value.startsWith("@")) {
    value = value.slice(1);
  }
  if (value.length === 0) {
    return { ok: false, error: { kind: "empty" } };
  }
  if (!DOMAIN_REGEX.test(value)) {
    return { ok: false, error: { kind: "invalid_format" } };
  }
  if (FREE_EMAIL_DOMAINS.has(value)) {
    return { ok: false, error: { kind: "free_email", domain: value } };
  }
  return { ok: true, domain: value };
}
