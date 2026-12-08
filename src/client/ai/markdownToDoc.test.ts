import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { fillFragment, markdownToNodes } from "./markdownToDoc";

const text = (value: string, ...marks: string[]) => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});

describe("markdownToNodes", () => {
  it("見出し・段落・太字・斜体・コード・取り消し線", () => {
    expect(markdownToNodes("# 題\n\nあ **太** と *斜* と `c` と ~~消~~")).toEqual([
      { type: "heading", attrs: { level: 1 }, content: [text("題")] },
      {
        type: "paragraph",
        content: [
          text("あ "),
          text("太", "bold"),
          text(" と "),
          text("斜", "italic"),
          text(" と "),
          text("c", "code"),
          text(" と "),
          text("消", "strike"),
        ],
      },
    ]);
  });

  it("[[ページ名]] は本物のリンク(wikiLink)にし、分かるページの id を持たせる", () => {
    const nodes = markdownToNodes("見る [[旅行の計画]] と [[未知]]。", (title) =>
      title === "旅行の計画" ? "page-1" : null,
    );
    expect(nodes).toEqual([
      {
        type: "paragraph",
        content: [
          text("見る "),
          { type: "wikiLink", attrs: { title: "旅行の計画", targetId: "page-1" } },
          text(" と "),
          { type: "wikiLink", attrs: { title: "未知", targetId: null } },
          text("。"),
        ],
      },
    ]);
  });

  it("太字の中の [[リンク]] も本物のリンクになる", () => {
    const [paragraph] = markdownToNodes("**[[A]]**");
    expect(paragraph?.content).toEqual([
      { type: "wikiLink", attrs: { title: "A", targetId: null } },
    ]);
  });

  it("コードの中の [[...]] はそのまま文字", () => {
    const [paragraph] = markdownToNodes("`[[A]]`");
    expect(paragraph?.content).toEqual([text("[[A]]", "code")]);
  });

  it("#タグ は tag マークにする(語頭だけ)", () => {
    const [paragraph] = markdownToNodes("旅 #旅行 #京都 a#b");
    expect(paragraph?.content).toEqual([
      text("旅 "),
      text("#旅行", "tag"),
      text(" "),
      text("#京都", "tag"),
      text(" a#b"),
    ]);
  });

  it("箇条書き・番号つき・入れ子", () => {
    expect(markdownToNodes("- a\n  - b\n- c\n\n1. x\n2. y")).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [text("a")] },
              {
                type: "bulletList",
                content: [
                  { type: "listItem", content: [{ type: "paragraph", content: [text("b")] }] },
                ],
              },
            ],
          },
          { type: "listItem", content: [{ type: "paragraph", content: [text("c")] }] },
        ],
      },
      {
        type: "orderedList",
        attrs: { start: 1 },
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [text("x")] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [text("y")] }] },
        ],
      },
    ]);
  });

  it("引用・区切り線・コードブロック", () => {
    expect(markdownToNodes("> 引\n\n---\n\n```ts\nlet a;\n```")).toEqual([
      { type: "blockquote", content: [{ type: "paragraph", content: [text("引")] }] },
      { type: "horizontalRule" },
      { type: "codeBlock", attrs: { language: "ts" }, content: [text("let a;")] },
    ]);
  });

  it("リンクは http(s)・mailto・相対だけ残し、それ以外は文字だけにする", () => {
    const [ok, bad] = markdownToNodes("[a](https://example.com)\n\n[b](javascript:alert(1))");
    expect(ok?.content).toEqual([
      {
        type: "text",
        text: "a",
        marks: [{ type: "link", attrs: { href: "https://example.com" } }],
      },
    ]);
    expect(bad?.content).toEqual([text("b")]);
  });

  it("生の HTML は文字として入れる", () => {
    const [paragraph] = markdownToNodes("<script>x</script>");
    expect(JSON.stringify(paragraph)).not.toContain('"type":"script"');
    expect(paragraph?.content?.map((n) => n.text).join("")).toContain("<script>");
  });

  it("空の入力でも空の段落を 1 つ返す", () => {
    expect(markdownToNodes("")).toEqual([{ type: "paragraph" }]);
  });
});

describe("markdownToNodes の細かい決まり", () => {
  const first = (markdown: string) => markdownToNodes(markdown)[0];
  const joined = (markdown: string) =>
    (first(markdown)?.content ?? []).map((node) => node.text ?? `<${node.type}>`).join("");

  it("行末の空白 2 つは改行(hardBreak)にする", () => {
    expect(first("あ  \nい")).toEqual({
      type: "paragraph",
      content: [text("あ"), { type: "hardBreak" }, text("い")],
    });
  });

  it("バックスラッシュのエスケープは、その文字だけを残す", () => {
    expect(joined("\\*a\\*")).toBe("*a*");
  });

  it("画像は代替テキストの文字だけにして、リンクにも画像にもしない(安全な URL でも)", () => {
    for (const url of ["https://example.com/x.png", "javascript:alert(1)"]) {
      expect(first(`![代替](${url})`)).toEqual({ type: "paragraph", content: [text("代替")] });
    }
  });

  it("リンクの URL は前後の空白を除いて残す", () => {
    expect(first("[名前](< https://example.com/a >)")).toEqual({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "名前",
          marks: [{ type: "link", attrs: { href: "https://example.com/a" } }],
        },
      ],
    });
  });

  it("安全な URL は http・https・mailto・サイト内の絶対パス・ページ内。大文字でもよい", () => {
    const kept = ["http://e.com", "HTTPS://e.com", "mailto:a@b.c", "/path", "#frag"];
    const dropped = [
      "//evil.com",
      "/\\evil.com",
      "xhttps://e.com",
      "ftp://e.com",
      "data:text/html,x",
    ];
    const hasLink = (url: string) =>
      JSON.stringify(first(`[x](<${url}>)`)).includes('"type":"link"');
    expect(kept.filter(hasLink)).toEqual(kept);
    expect(dropped.filter(hasLink)).toEqual([]);
  });

  it("#タグ は語頭だけ。先頭でも途中でも末尾でも、空の文字を作らない", () => {
    expect(first("#a b")).toEqual({
      type: "paragraph",
      content: [text("#a", "tag"), text(" b")],
    });
    expect(first("b #a")).toEqual({
      type: "paragraph",
      content: [text("b "), text("#a", "tag")],
    });
    expect(joined("x#c")).toBe("x#c");
    expect(JSON.stringify(first("x#c"))).not.toContain("tag");
  });

  it("[[ 名前 ]] の前後の空白は除き、そのタイトルでページを探す", () => {
    const asked: string[] = [];
    const nodes = markdownToNodes("[[ 京都 ]]", (title) => (asked.push(title), "k"));
    expect(nodes[0]?.content).toEqual([
      { type: "wikiLink", attrs: { title: "京都", targetId: "k" } },
    ]);
    expect(asked).toEqual(["京都"]);
  });

  it("コードブロックは最初の語を言語にし、中の [[ ]] はそのまま文字。空なら中身を持たない", () => {
    expect(markdownToNodes("```js title\n[[A]] x\n```")).toEqual([
      {
        type: "codeBlock",
        attrs: { language: "js" },
        content: [text("[[A]] x")],
      },
    ]);
    expect(markdownToNodes("```\n```")).toEqual([{ type: "codeBlock", attrs: { language: null } }]);
  });

  it("番号つきの箇条書きは始まりの番号を持つ", () => {
    expect(markdownToNodes("3. a\n4. b")[0]?.attrs).toEqual({ start: 3 });
    expect(markdownToNodes("1. a")[0]?.attrs).toEqual({ start: 1 });
  });

  it("チェックボックスは文字に残さない", () => {
    const list = first("- [ ] a\n- [x] b");
    const words = [...JSON.stringify(list).matchAll(/"text":"([^"]*)"/g)].map((m) => m[1]);
    expect(words.join("").replace(/\s/g, "")).toBe("ab");
  });

  it("項目が段落以外で始まるときは、先に空の段落を置く。空の項目は中身のない段落", () => {
    expect(markdownToNodes("- > 引用")[0]).toEqual({
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph" },
            { type: "blockquote", content: [{ type: "paragraph", content: [text("引用")] }] },
          ],
        },
      ],
    });
    expect(markdownToNodes("-")[0]?.content?.[0]).toEqual({
      type: "listItem",
      content: [{ type: "paragraph" }],
    });
  });

  it("中身のない引用は空の段落を 1 つ持つ", () => {
    expect(markdownToNodes(">")).toEqual([
      { type: "blockquote", content: [{ type: "paragraph" }] },
    ]);
  });

  it("字下げした HTML のブロックも、前後の空白を除いて段落にする", () => {
    expect(markdownToNodes("  <div>x</div>  ")[0]).toEqual({
      type: "paragraph",
      content: [text("<div>x</div>")],
    });
  });

  it("HTML のブロックと表は、前後の空白を除いた元の文字を段落にする", () => {
    expect(markdownToNodes("<div>**x**</div>\n\n後")).toEqual([
      { type: "paragraph", content: [text("<div>**x**</div>")] },
      { type: "paragraph", content: [text("後")] },
    ]);
    expect(markdownToNodes("|a|b|\n|-|-|\n|1|2|\n")).toEqual([
      { type: "paragraph", content: [text("|a|b|\n|-|-|\n|1|2|")] },
    ]);
  });
});

describe("fillFragment", () => {
  it("段落・見出し・リンク・マークを共有文書の形(要素と属性、テキストの装飾)で書く", () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("default");
    fillFragment(fragment, markdownToNodes("## 題\n\n**太** と [[A]]"));
    const [heading, paragraph] = fragment.toArray() as Y.XmlElement[];
    expect(heading?.nodeName).toBe("heading");
    expect(heading?.getAttribute("level")).toBe(2);
    expect(paragraph?.nodeName).toBe("paragraph");
    const [richText, link] = (paragraph as Y.XmlElement).toArray() as [Y.XmlText, Y.XmlElement];
    expect(richText.toDelta()).toEqual([
      { insert: "太", attributes: { bold: {} } },
      { insert: " と " },
    ]);
    expect(link.nodeName).toBe("wikiLink");
    expect(link.getAttribute("title")).toBe("A");
    expect(link.getAttribute("targetId")).toBeUndefined();
  });

  it("値のない属性(リンク先が未定の wikiLink の targetId)は書かない", () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("default");
    fillFragment(fragment, [
      { type: "paragraph", content: [{ type: "wikiLink", attrs: { title: "T", targetId: null } }] },
    ]);
    const link = (fragment.get(0) as Y.XmlElement).get(0) as Y.XmlElement;
    expect(link.getAttributes()).toEqual({ title: "T" });
  });

  it("既存の末尾に足す", () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("default");
    fillFragment(fragment, markdownToNodes("a"));
    fillFragment(fragment, markdownToNodes("b"));
    expect(fragment.length).toBe(2);
  });
});
