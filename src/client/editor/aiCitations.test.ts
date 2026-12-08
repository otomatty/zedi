// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendLinkLine,
  editorLines,
  hasCursor,
  highlightLines,
  insertAfterCursor,
  scrollToLine,
} from "./aiCitations";
import { createEditor } from "./createEditor";

let editor: Editor;
beforeEach(() => {
  const element = document.createElement("div");
  document.body.append(element);
  editor = createEditor({ element, searchTargets: async () => [] });
});
afterEach(() => {
  editor.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});

const html = () => editor.getHTML();
// happy-dom では focus() が focus イベントを出さないので、利用者がクリックした状態を作る。
const placeCursor = () => editor.view.dom.dispatchEvent(new FocusEvent("focus"));

describe("editorLines", () => {
  it("最上位のブロックごとのテキスト。リンクは [[ ]]、空のブロックも 1 行", () => {
    editor.commands.setContent(
      "<p>一行目</p><p></p><h2>見出し</h2><ul><li><p>a</p></li><li><p>b</p></li></ul>" +
        '<p>見る <span data-wiki-link="" title="京都" targetid="x"></span> へ</p>',
    );
    expect(editorLines(editor)).toEqual(["一行目", "", "見出し", "a\nb", "見る [[京都]] へ"]);
  });
});

describe("editorLines の中身", () => {
  it("リンク以外の行内ノード(改行)は文字にしない", () => {
    editor.commands.setContent("<p>a<br>b</p>");
    expect(editorLines(editor)).toEqual(["ab"]);
  });
});

describe("highlightLines", () => {
  it("根拠の行(最上位ブロックの番号)に、番号つきの印を付け、空にすると外す", () => {
    editor.commands.setContent("<p>a</p><p>b</p><p>c</p>");
    highlightLines(editor, [
      { line: 0, ns: [1] },
      { line: 2, ns: [2, 3] },
    ]);
    const marked = [...editor.view.dom.children].map((el) => [
      el.classList.contains("cited"),
      el.getAttribute("data-cite"),
    ]);
    expect(marked).toEqual([
      [true, "1"],
      [false, null],
      [true, "2,3"],
    ]);
    highlightLines(editor, []);
    expect(editor.view.dom.querySelector(".cited")).toBeNull();
  });

  it("範囲外の行は無視し、flash の行だけ点滅の印を付けて、時間がたつと外す", () => {
    vi.useFakeTimers();
    editor.commands.setContent("<p>a</p><p>b</p>");
    highlightLines(
      editor,
      [
        { line: 0, ns: [1] },
        { line: 9, ns: [2] },
      ],
      0,
    );
    expect(editor.view.dom.querySelectorAll(".cited")).toHaveLength(1);
    expect(editor.view.dom.querySelector(".cited.flash")).not.toBeNull();
    vi.advanceTimersByTime(2000);
    expect(editor.view.dom.querySelector(".cited.flash")).toBeNull();
    expect(editor.view.dom.querySelector(".cited")).not.toBeNull();
  });

  it("点滅の途中で別の強調に替えると、前の点滅の戻しは働かない", () => {
    vi.useFakeTimers();
    editor.commands.setContent("<p>a</p><p>b</p>");
    highlightLines(editor, [{ line: 0, ns: [1] }], 0);
    highlightLines(editor, [{ line: 1, ns: [2] }]);
    vi.advanceTimersByTime(2000);
    const marked = [...editor.view.dom.children].map((el) => el.classList.contains("cited"));
    expect(marked).toEqual([false, true]);
  });

  it("点滅しない強調は、あとで戻す予約をしない", () => {
    vi.useFakeTimers();
    editor.commands.setContent("<p>a</p>");
    const before = vi.getTimerCount();
    highlightLines(editor, [{ line: 0, ns: [1] }]);
    expect(vi.getTimerCount()).toBe(before);
  });

  it("閉じたエディタには何もしない", () => {
    const element = document.createElement("div");
    const closed = createEditor({ element, searchTargets: async () => [] });
    closed.destroy();
    expect(() => highlightLines(closed, [{ line: 0, ns: [1] }])).not.toThrow();
  });

  it("点滅を外すときは、編集で動いた先の印から外す(依頼のときの行番号では作り直さない)", () => {
    vi.useFakeTimers();
    editor.commands.setContent("<p>a</p><p>b</p>");
    highlightLines(editor, [{ line: 1, ns: [4] }], 1);
    editor.commands.insertContentAt(0, "<p>新</p>");
    vi.advanceTimersByTime(2000);
    const marked = [...editor.view.dom.children].map((el) => [
      el.classList.contains("cited"),
      el.classList.contains("flash"),
      el.getAttribute("data-cite"),
    ]);
    expect(marked).toEqual([
      [false, false, null],
      [false, false, null],
      [true, false, "4"],
    ]);
  });

  it("点滅を外す前にエディタを閉じても落ちない", () => {
    vi.useFakeTimers();
    editor.commands.setContent("<p>a</p>");
    highlightLines(editor, [{ line: 0, ns: [1] }], 0);
    editor.destroy();
    expect(() => vi.advanceTimersByTime(2000)).not.toThrow();
  });

  it("文章を編集しても印は同じブロックについていく", () => {
    editor.commands.setContent("<p>a</p><p>b</p>");
    highlightLines(editor, [{ line: 1, ns: [1] }]);
    editor.commands.insertContentAt(1, "x");
    expect(editor.view.dom.children[1]?.classList.contains("cited")).toBe(true);
  });
});

describe("scrollToLine", () => {
  it("その行の要素へスクロールする", () => {
    editor.commands.setContent("<p>a</p><p>b</p>");
    const target = editor.view.dom.children[1] as HTMLElement;
    target.scrollIntoView = vi.fn();
    scrollToLine(editor, 1);
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
  });

  it("範囲外なら何もしない(先頭へも動かない)", () => {
    editor.commands.setContent("<p>a</p>");
    const first = editor.view.dom.children[0] as HTMLElement;
    first.scrollIntoView = vi.fn();
    expect(() => scrollToLine(editor, 5)).not.toThrow();
    scrollToLine(editor, -1);
    expect(first.scrollIntoView).not.toHaveBeenCalled();
  });

  it("先頭の行にもスクロールでき、scrollIntoView のない環境でも落ちない", () => {
    editor.commands.setContent("<p>a</p>");
    const first = editor.view.dom.children[0] as HTMLElement;
    first.scrollIntoView = vi.fn();
    scrollToLine(editor, 0);
    expect(first.scrollIntoView).toHaveBeenCalledTimes(1);
    (first as { scrollIntoView?: unknown }).scrollIntoView = undefined;
    expect(() => scrollToLine(editor, 0)).not.toThrow();
  });
});

describe("insertAfterCursor", () => {
  const nodes = [{ type: "paragraph", content: [{ type: "text", text: "新" }] }];

  it("カーソルがあるブロックの後ろに入れる", () => {
    editor.commands.setContent("<p>a</p><p>b</p><p>c</p>");
    placeCursor();
    editor.commands.setTextSelection(2);
    expect(hasCursor(editor)).toBe(true);
    insertAfterCursor(editor, nodes);
    expect(html()).toBe("<p>a</p><p>新</p><p>b</p><p>c</p>");
  });

  it("カーソルを置いていないなら末尾に入れる", () => {
    editor.commands.setContent("<p>a</p><p>b</p>");
    expect(hasCursor(editor)).toBe(false);
    editor.commands.setTextSelection(1);
    insertAfterCursor(editor, nodes);
    expect(html()).toBe("<p>a</p><p>b</p><p>新</p>");
  });

  it("ブロックではなく文書全体を選んでいるときは、末尾に入れる", () => {
    editor.commands.setContent("<p>a</p><p>b</p>");
    placeCursor();
    editor.commands.selectAll();
    insertAfterCursor(editor, nodes);
    expect(html()).toBe("<p>a</p><p>b</p><p>新</p>");
  });

  it("リストの中にカーソルがあっても、リストの外(後ろ)に入れる", () => {
    editor.commands.setContent("<ul><li><p>a</p></li></ul><p>z</p>");
    placeCursor();
    editor.commands.setTextSelection(4);
    insertAfterCursor(editor, nodes);
    expect(html()).toBe("<ul><li><p>a</p></li></ul><p>新</p><p>z</p>");
  });
});

describe("appendLinkLine", () => {
  it("末尾に [[タイトル]] だけの行を足す", () => {
    editor.commands.setContent("<p>a</p>");
    appendLinkLine(editor, "新ページ", "page-9");
    expect(editorLines(editor)).toEqual(["a", "[[新ページ]]"]);
    expect(html()).toContain('data-wiki-link=""');
    expect(html()).toContain('targetid="page-9"');
  });
});
