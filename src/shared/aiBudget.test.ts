import { describe, expect, it } from "vitest";
import { SOURCE_CHAR_BUDGET, cutHead, fitLines } from "./aiBudget";

describe("fitLines", () => {
  it("予算は 20,000 文字", () => {
    expect(SOURCE_CHAR_BUDGET).toBe(20_000);
  });

  it("収まる行はそのまま、空行も含めて並びを変えない", () => {
    expect(fitLines(["a", "", "bb", " "], 10)).toEqual(["a", "", "bb", " "]);
  });

  it("空白だけの行は、長くても予算に数えない", () => {
    expect(fitLines(["aa", "          ", "b"], 3)).toEqual(["aa", "          ", "b"]);
  });

  it("先頭からの接頭辞だけを返し、行番号がずれない。ちょうど予算なら入る", () => {
    expect(fitLines(["aa", "", "bb", "cc", "dd"], 4)).toEqual(["aa", "", "bb"]);
    expect(fitLines(["aa", "bb"], 4)).toEqual(["aa", "bb"]);
    expect(fitLines(["aa", "bb"], 3)).toEqual(["aa"]);
  });

  it("途中の行が入らなければ、そこで止める(あとの短い行は拾わない)", () => {
    expect(fitLines(["aa", "bbbb", "c"], 4)).toEqual(["aa"]);
  });

  it("最初の本文の行が予算より大きいときは、その先頭だけを残す。前の空行は保つ", () => {
    expect(fitLines(["abcdef", "g"], 4)).toEqual(["abcd"]);
    expect(fitLines(["", "abcdef"], 4)).toEqual(["", "abcd"]);
    expect(fitLines(["a😀b"], 2)).toEqual(["a"]);
  });

  it("日本語 10 万文字の本文でも、20,000 文字以内になる", () => {
    const lines = Array.from({ length: 1000 }, () => "あ".repeat(100));
    const sent = fitLines(lines);
    expect(sent.join("").length).toBe(20_000);
    expect(sent).toEqual(lines.slice(0, 200));
  });
});

describe("cutHead", () => {
  it("サロゲートの前半で終わるときだけ 1 文字落とす", () => {
    expect(cutHead("a\uD800b", 2)).toBe("a");
    expect(cutHead("a\uDC00b", 2)).toBe("a\uDC00");
    expect(cutHead("abc", 5)).toBe("abc");
    expect(cutHead("ab\uD800c", 3)).toBe("ab");
    expect(cutHead("ab\uD83Dc", 4)).toBe("ab\uD83Dc");
  });
});
