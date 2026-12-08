// @vitest-environment happy-dom
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { afterEach, describe, expect, it } from "vitest";
import { extractPageIndex } from "../../worker/realtime/pageIndex";
import { extractPlainText } from "../../worker/realtime/plainText";
import { createEditor } from "../editor/createEditor";
import { fillFragment, markdownToNodes } from "./markdownToDoc";

const DRAFT = `## 午前

嵐山を **歩く**。[[旅行の計画]] を見る #京都

- 竹林
  - 渡月橋
1. 湯豆腐

> 早めに休む

\`\`\`
code
\`\`\``;

afterEach(() => document.body.replaceChildren());

describe("下書きを共有文書に書く", () => {
  const doc = new Y.Doc();
  fillFragment(
    doc.getXmlFragment("default"),
    markdownToNodes(DRAFT, () => "page-1"),
  );

  it("サーバーが本文の索引に使う読み取りで、リンクとタグと本文が取れる", () => {
    expect(extractPageIndex(doc)).toMatchObject({
      links: [{ key: "旅行の計画", title: "旅行の計画" }],
      tags: [{ key: "京都", tag: "京都" }],
    });
    const text = extractPlainText(doc);
    expect(text).toContain("嵐山を 歩く。[[旅行の計画]] を見る #京都");
    expect(text).toContain("渡月橋");
  });

  it("エディタが同じ文書を開くと、段落・見出し・リスト・リンクとして表示する", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const editor = createEditor({
      element,
      collaboration: {
        doc,
        provider: { awareness: new Awareness(doc) },
        user: { name: "u", color: "#000000" },
        carets: "off",
      },
      searchTargets: async () => [],
    });
    const html = editor.getHTML();
    editor.destroy();
    expect(html).toContain("<h2>午前</h2>");
    expect(html).toContain("<strong>歩く</strong>");
    expect(html).toContain('data-wiki-link=""');
    expect(html).toContain('targetid="page-1"');
    expect(html).toContain('<span data-tag="" class="tag">#京都</span>');
    expect(html).toContain("<ul><li><p>竹林</p><ul><li><p>渡月橋</p></li></ul></li></ul>");
    expect(html).toContain("<ol><li><p>湯豆腐</p></li></ol>");
    expect(html).toContain("<blockquote><p>早めに休む</p></blockquote>");
    expect(html).toContain("<pre><code>code</code></pre>");
  });
});
