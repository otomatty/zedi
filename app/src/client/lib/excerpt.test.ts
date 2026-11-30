import { describe, expect, it } from "vitest";
import { parseExcerpt } from "./excerpt";

/** Segments of stored previews. / 保存済みプレビューのセグメント。 */
describe("parseExcerpt", () => {
  it("preserves plain text and whitespace around wiki titles and tags", () => {
    expect(parseExcerpt("次は [[設計メモ]] と #タグ-2\nを参照")).toEqual([
      { kind: "text", text: "次は " },
      { kind: "link", text: "設計メモ" },
      { kind: "text", text: " と " },
      { kind: "link", text: "#タグ-2" },
      { kind: "text", text: "\nを参照" },
    ]);
  });

  it("preserves a tag inside a wiki title and separates adjacent wiki titles", () => {
    expect(parseExcerpt("[[#旅行]][[目次]]")).toEqual([
      { kind: "link", text: "#旅行" },
      { kind: "link", text: "目次" },
    ]);
  });

  it("keeps unmatched brackets and lone hashes in plain text", () => {
    const preview = "[[未完成 と #、 [[]]";
    expect(parseExcerpt(preview)).toEqual([{ kind: "text", text: preview }]);
    expect(parseExcerpt("")).toEqual([]);
  });
});
