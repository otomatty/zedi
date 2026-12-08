import { describe, expect, it } from "vitest";
import { SOURCE_CHAR_BUDGET, fitSources, toBlocks } from "./aiSources";

describe("toBlocks", () => {
  it("空行と空白だけの行を除き、元の行番号を残す", () => {
    expect(toBlocks(["a", "", "  ", "b"])).toEqual({ blocks: ["a", "b"], lineIndex: [0, 3] });
  });

  it("本文は改行で行に分ける(CRLF も)", () => {
    expect(toBlocks("a\r\n\nb\nc".split(/\r?\n/))).toEqual({
      blocks: ["a", "b", "c"],
      lineIndex: [0, 2, 3],
    });
  });
});

const doc = (title: string, lines: string[], pageId: string | null = title) => ({
  pageId,
  title,
  ...toBlocks(lines),
});

describe("fitSources", () => {
  it("予算に収まるものはそのまま、順序を保つ", () => {
    const docs = fitSources(doc("now", ["a", "b"]), [doc("x", ["c"]), doc("y", ["d"])], 100);
    expect(docs.map((d) => d.title)).toEqual(["now", "x", "y"]);
    expect(docs[0]?.blocks).toEqual(["a", "b"]);
  });

  it("今のページを先に取り、つながるページは後ろから切り詰める", () => {
    const docs = fitSources(
      doc("now", ["aaaa", "bbbb"]),
      [doc("x", ["cccc", "dddd"]), doc("y", ["eeee"])],
      12,
    );
    expect(docs.map((d) => [d.title, d.blocks])).toEqual([
      ["now", ["aaaa", "bbbb"]],
      ["x", ["cccc"]],
    ]);
  });

  it("行の途中では切らず、ちょうど予算の長さなら入る", () => {
    const docs = fitSources(doc("now", ["abcde", "fghij"]), [], 10);
    expect(docs[0]?.blocks).toEqual(["abcde", "fghij"]);
    expect(fitSources(doc("now", ["abcde", "fghij"]), [], 9)[0]?.blocks).toEqual(["abcde"]);
  });

  it("今のページ自身が予算を超えるときも、行の境目で切る", () => {
    const docs = fitSources(doc("now", ["aaa", "bbb", "ccc"]), [doc("x", ["zz"])], 7);
    expect(docs.map((d) => [d.title, d.blocks])).toEqual([["now", ["aaa", "bbb"]]]);
  });

  it("今のページの最初のブロックが予算より大きいときは、その先頭を予算分だけ残す(元の行番号のまま)", () => {
    const current = { ...doc("now", ["abcdefghij", "k"]), lineIndex: [3, 4] };
    const [kept] = fitSources(current, [doc("x", ["zz"])], 4);
    expect(kept?.blocks).toEqual(["abcd"]);
    expect(kept?.lineIndex).toEqual([3]);
  });

  it("切るときにサロゲートペアを割らない。つながるページの大きな行は、残さない", () => {
    const [kept] = fitSources(doc("now", ["a😀b"]), [], 2);
    expect(kept?.blocks).toEqual(["a"]);
    expect(fitSources(doc("now", ["a"]), [doc("x", ["bbbbbb"])], 3).map((d) => d.title)).toEqual([
      "now",
    ]);
  });

  it("切り口がサロゲートの前半だけになるときは、その 1 文字を落とす。ほかの文字は落とさない", () => {
    expect(fitSources(doc("now", ["a\uD800b"]), [], 2)[0]?.blocks).toEqual(["a"]);
    expect(fitSources(doc("now", ["a\uDBFFb"]), [], 2)[0]?.blocks).toEqual(["a"]);
    expect(fitSources(doc("now", ["abc"]), [], 2)[0]?.blocks).toEqual(["ab"]);
    expect(fitSources(doc("now", ["a\uDC00b"]), [], 2)[0]?.blocks).toEqual(["a\uDC00"]);
  });

  it("予算が 0 なら、先頭を残す余地もないので文書に含めない。切った行の番号は元のまま", () => {
    expect(fitSources(doc("now", ["abc"]), [], 0)).toEqual([]);
    const current = { ...doc("now", ["aa", "bb", "cc"]), lineIndex: [2, 5, 9] };
    expect(fitSources(current, [], 4)[0]?.lineIndex).toEqual([2, 5]);
  });

  it("行が 1 つも入らない文書は含めない(空の文書は API が受け付けない)", () => {
    expect(fitSources(doc("now", []), [doc("x", ["a"])], 10).map((d) => d.title)).toEqual(["x"]);
    expect(fitSources(doc("now", ["a"]), [doc("x", ["bbbb"])], 3).map((d) => d.title)).toEqual([
      "now",
    ]);
  });

  it("既定の予算はおよそ 20,000 文字", () => {
    expect(SOURCE_CHAR_BUDGET).toBe(20_000);
    const line = "あ".repeat(100);
    const lines = Array.from({ length: 300 }, () => line);
    const total = fitSources(doc("now", lines), [])
      .flatMap((d) => d.blocks)
      .join("").length;
    expect(total).toBe(20_000);
  });
});
