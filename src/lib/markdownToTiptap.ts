/**
 * `# X` は本文の見出しに変換せず、`# X` というテキストの paragraph として残す
 * (ページの h1 はタイトル input が担い、`markdownExport.ts` との round-trip を保つため)。
 * `dropLeadingH1: true` は AI 生成 Markdown が先頭に出すタイトル行を 1 行だけ除く。
 */

import { parseInlineContent, type TiptapTextNode } from "./markdownToTiptapHelpers";
import { transformMermaidCodeBlocksInContent } from "@/components/editor/extensions/transformMermaidCodeBlocksInContent";

type TiptapBlockNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Array<TiptapBlockNode | TiptapTextNode>;
};

export interface ConvertMarkdownToTiptapOptions {
  /** 既定 `false`。人手入力では `# X` をリテラル paragraph として残す。 */
  dropLeadingH1?: boolean;
}

/**
 * 入力は LF 正規化済みであること。先行行は「空白だけの行」に限る。
 * `\s*` にすると インデント付き `# comment` まで H1 として消してしまう。
 */
function stripLeadingH1Line(normalized: string): string {
  // `(?:[ \t]*\n)*` consumes zero or more blank-only lines (horizontal whitespace +
  // newline). The negative lookahead `(?!#)` ensures we only match a single `#` (not
  // `##`, `###`, ...). `[^\n]*` captures the remainder of the heading line and the
  // trailing `\n?` consumes its line break.
  const match = normalized.match(/^(?:[ \t]*\n)*# (?!#)[^\n]*\n?/);
  if (!match) return normalized;
  return normalized.slice(match[0].length);
}

export function convertMarkdownToTiptapContent(
  markdown: string,
  options?: ConvertMarkdownToTiptapOptions,
): string {
  // CRLF/CR を LF に正規化してから後続処理（H1 ストリップ、行分割）を一括で行う。
  // Normalize CRLF/CR to LF once, then run downstream steps (H1 strip, line split).
  let normalized = markdown.replace(/\r\n?/g, "\n");
  if (options?.dropLeadingH1) {
    normalized = stripLeadingH1Line(normalized);
  }
  const lines = normalized.endsWith("\n")
    ? normalized.slice(0, -1).split("\n")
    : normalized.split("\n");
  const doc: { type: "doc"; content: TiptapBlockNode[] } = {
    type: "doc",
    content: [],
  };

  for (const line of lines) {
    if (line.trim() === "") {
      doc.content.push({ type: "paragraph" });
      continue;
    }

    if (line.startsWith("##### ")) {
      doc.content.push({
        type: "heading",
        attrs: { level: 5 },
        content: parseInlineContent(line.slice(6)),
      });
      continue;
    }

    if (line.startsWith("#### ")) {
      doc.content.push({
        type: "heading",
        attrs: { level: 4 },
        content: parseInlineContent(line.slice(5)),
      });
      continue;
    }

    if (line.startsWith("### ")) {
      doc.content.push({
        type: "heading",
        attrs: { level: 3 },
        content: parseInlineContent(line.slice(4)),
      });
      continue;
    }

    if (line.startsWith("## ")) {
      doc.content.push({
        type: "heading",
        attrs: { level: 2 },
        content: parseInlineContent(line.slice(3)),
      });
      continue;
    }

    // `# X` は本文 h1 として変換しない: ページのタイトル input が h1 を担うため、
    // 該当行はそのまま `# X` というテキストを含む paragraph として残し、後段の
    // 既定パラグラフ分岐に委ねる。
    // `# X` is intentionally NOT converted into a body heading; the page title field is the
    // canonical h1, so the line falls through to the default paragraph branch and survives
    // verbatim as a `# X` text paragraph.

    if (line.startsWith("- ") || line.startsWith("* ")) {
      const listItem: TiptapBlockNode = {
        type: "listItem",
        content: [
          {
            type: "paragraph",
            content: parseInlineContent(line.slice(2)),
          },
        ],
      };

      const lastNode = doc.content[doc.content.length - 1];
      if (lastNode?.type === "bulletList") {
        if (!lastNode.content) lastNode.content = [];
        lastNode.content.push(listItem);
      } else {
        doc.content.push({
          type: "bulletList",
          content: [listItem],
        });
      }
      continue;
    }

    doc.content.push({
      type: "paragraph",
      content: parseInlineContent(line),
    });
  }

  // `codeBlock` + `language: "mermaid"` を `mermaid` ノードに正規化する。
  // 現状この変換器は codeBlock を出さないが、将来 fenced code 対応を入れた際の
  // 取りこぼし防止と、外部経由で同形の JSON が渡るケースの一貫性のために通す。
  // Normalise any `codeBlock` + `language: "mermaid"` into a dedicated `mermaid`
  // node. The current converter doesn't emit code blocks, but running the
  // transform keeps the output consistent if fenced-code support is added
  // later or if an external caller hands us a doc containing them.
  const normalised = transformMermaidCodeBlocksInContent(doc);

  return JSON.stringify(normalised);
}
