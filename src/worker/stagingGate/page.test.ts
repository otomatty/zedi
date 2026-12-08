import { describe, expect, it } from "vitest";
import { renderGatePage } from "./page";

describe("renderGatePage", () => {
  it("works before the app assets are accessible", () => {
    const html = renderGatePage("/", false);

    expect(html).not.toMatch(/<(?:script|img|use)\b/i);
    const stylesheets = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/gi) ?? [];
    expect(stylesheets).toEqual([
      expect.stringMatching(/\bhref="https:\/\/fonts\.googleapis\.com\//),
    ]);
    expect(html.match(/<style>([\s\S]*?)<\/style>/)?.[1]).toMatch(/prefers-color-scheme:\s*dark/);
  });

  it("identifies Zedi and explains staging access and the 30-day duration", () => {
    const html = renderGatePage("/", false);

    expect(html).toMatch(/>Zedi</);
    expect(html).toMatch(/>STAGING</);
    expect(html).toMatch(/<h1\b[^>]*>ステージングへの\s*<br\s*\/?>\s*アクセス<\/h1>/);
    expect(html).toContain("30 日間入力を省けます");
  });

  it("associates the bilingual label with the password input", () => {
    const html = renderGatePage("/", false);

    expect(html).toMatch(
      /<label\b[^>]*\bfor="passphrase"[^>]*>\s*合言葉.*?\/ Passphrase.*?<\/label>/s,
    );
    expect(html).toMatch(/<input\b(?=[^>]*\bid="passphrase")(?=[^>]*\btype="password")[^>]*>/);
  });

  it("only identifies the input as invalid after an incorrect passphrase", () => {
    const normalPage = renderGatePage("/", false);
    const errorPage = renderGatePage("/", true);

    expect(normalPage).not.toMatch(/<[^>]*\s(?:role="alert"|aria-invalid\s*=)/);
    expect(normalPage).not.toMatch(
      /<input\b(?=[^>]*\sname="passphrase")[^>]*\saria-describedby\s*=/,
    );
    expect(errorPage).toMatch(
      /<p\b[^>]*\brole="alert"[^>]*>\s*合言葉が違います。.*?Incorrect passphrase\./s,
    );
    expect(errorPage).toMatch(
      /<input\b(?=[^>]*\bname="passphrase")(?=[^>]*\baria-invalid="true")[^>]*>/,
    );
  });

  it("uses the error message as the password input description after an incorrect passphrase", () => {
    const html = renderGatePage("/", true);
    const errorId = html.match(/<p\b(?=[^>]*\srole="alert")[^>]*\sid="([^"]+)"/)?.[1];
    const describedBy = html.match(
      /<input\b(?=[^>]*\sname="passphrase")[^>]*\saria-describedby="([^"]+)"/,
    )?.[1];

    expect(errorId).toBe("passphrase-error");
    expect(describedBy).toBe(errorId);
  });

  it("preserves a next value with HTML characters as a hidden input value", () => {
    const next = '/search?q="><script>&sort=recent';
    const html = renderGatePage(next, false);

    expect(html).not.toMatch(/<script\b/i);
    const hiddenInput = html.match(/<input\b(?=[^>]*\btype="hidden")(?=[^>]*\bname="next")[^>]*>/);
    expect(hiddenInput?.[0]).toContain(
      'value="/search?q=&quot;&gt;&lt;script&gt;&amp;sort=recent"',
    );
  });
});
