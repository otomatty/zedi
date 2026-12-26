// @vitest-environment happy-dom
import { getSchema, Node } from "@tiptap/core";
import { DOMParser } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { findSlashMatch, findWikiLinkMatch } from "./suggestionMatch";

const schema = getSchema([
  StarterKit,
  Node.create({
    name: "wikiLink",
    inline: true,
    group: "inline",
    atom: true,
    parseHTML: () => [{ tag: "span[data-wiki-link]" }],
  }),
]);

function position(html: string, offsetFromEnd = 0) {
  const element = document.createElement("div");
  element.innerHTML = html;
  const doc = DOMParser.fromSchema(schema).parse(element, { preserveWhitespace: true });
  return doc.resolve(doc.content.size - 1 - offsetFromEnd);
}

describe("WikiLink matching", () => {
  it.each([
    ["<p>これは[[</p>", 0, 4, 6, "[[", ""],
    ["<p>abc[[two words</p>", 0, 4, 15, "[[two words", "two words"],
    ["<p>[[一]]と[[二</p>", 0, 7, 10, "[[二", "二"],
    ["<p>[[古い[[新しい</p>", 0, 5, 10, "[[新しい", "新しい"],
    ["<p>前の段落</p><p>[[題</p>", 0, 7, 10, "[[題", "題"],
    ["<p>前<span data-wiki-link></span>[[題</p>", 0, 3, 6, "[[題", "題"],
    ["<p>前<strong>[[太</strong>字</p>", 0, 2, 6, "[[太字", "太字"],
    ["<p>前[[題ここから右</p>", 5, 2, 5, "[[題", "題"],
    ["<p>前<code>[[秘密😀</code>[[題</p>", 0, 8, 11, "[[題", "題"],
  ])("matches %s (offset from end %i)", (html, offset, from, to, text, query) => {
    expect(findWikiLinkMatch(position(html, offset))).toEqual({ range: { from, to }, text, query });
  });

  it.each([
    "<p>候補なし</p>",
    "<p>前[</p>",
    "<p>[[題]]の後ろ</p>",
    "<p>[[題<span data-wiki-link></span>の後ろ</p>",
    "<p>[[前の段落</p><p>次の段落</p>",
    "<pre><code>[[題</code></pre>",
    "<p>旧記法は<code>[[秘密</code>と書く</p>",
    "<p>旧記法は<code>[[秘密</code></p>",
    "<p>前<code>[[題</code>後</p>",
  ])("rejects %s", (html) => {
    const offset = html.includes("</code>後") ? 2 : 0;
    expect(findWikiLinkMatch(position(html, offset))).toBeNull();
  });
});

describe("slash matching", () => {
  it.each([
    ["<p>/</p>", 1, 2, "/", ""],
    ["<p>/不明</p>", 1, 4, "/不明", "不明"],
    ["<p>abc /不明</p>", 5, 8, "/不明", "不明"],
    ["<p>これは/h1</p>", 4, 7, "/h1", "h1"],
    ["<p>次は、/画像</p>", 4, 7, "/画像", "画像"],
    ["<p>前　/不明</p>", 3, 6, "/不明", "不明"],
    ["<p>前/</p>", 2, 3, "/", ""],
    ["<p><span data-wiki-link></span>/h2</p>", 2, 5, "/h2", "h2"],
    ["<p>前<strong>/h</strong>1</p>", 2, 5, "/h1", "h1"],
    ["<p>前<code>/見出し😀</code>/h1</p>", 8, 11, "/h1", "h1"],
  ])("matches %s", (html, from, to, text, query) => {
    expect(findSlashMatch(position(html))).toEqual({ range: { from, to }, text, query });
  });

  it.each([
    "<p>本文のみ</p>",
    "<p>https://</p>",
    "<p>1/2</p>",
    "<p>and/or</p>",
    "<p>//</p>",
    "<p>。//h1</p>",
    "<p>/h1 </p>",
    "<p>/h1 次</p>",
    "<p>これは/h1 次</p>",
    "<p>平日/休日</p>",
    "<pre><code>/h1</code></pre>",
    "<p>見出しは<code>/h</code>1</p>",
    "<p>見出しは<code>/h1</code></p>",
    "<p>/h<span data-wiki-link></span>1</p>",
    "<p>/h<code>1</code>続き</p>",
    "<p>前<code>/h1</code>後</p>",
  ])("rejects %s", (html) => {
    const offset = html.includes("</code>後") ? 2 : 0;
    expect(findSlashMatch(position(html, offset))).toBeNull();
  });
});
