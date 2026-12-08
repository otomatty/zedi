import { marked, type Token, type Tokens } from "marked";
import * as Y from "yjs";

export interface PmNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PmNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

type Mark = NonNullable<PmNode["marks"]>[number];
type ResolveLink = (title: string) => string | null;

const SAFE_URL = /^(?:https?:|mailto:|\/(?![/\\])|#)/i;
const WIKI_LINK = /\[\[([^[\]\n]+)\]\]/g;
const TAG = /(^|\s)(#[\p{L}\p{N}_-]+)/gu;
// marked が `[[x]]` を参照リンクとして崩さないよう、字句解析の間だけ私用領域の文字に置く。
const LINK_OPEN = "";
const LINK_CLOSE = "";
const LINK_PLACEHOLDER = new RegExp(`${LINK_OPEN}(\\d+)${LINK_CLOSE}`, "g");

const restoreLinks = (value: string, titles: string[]): string =>
  value.replace(LINK_PLACEHOLDER, (_, index: string) => `[[${titles[Number(index)] ?? ""}]]`);

const withMarks = (node: PmNode, marks: Mark[]): PmNode =>
  marks.length > 0 ? { ...node, marks } : node;

function textNodes(value: string, marks: Mark[], titles: string[], resolve: ResolveLink): PmNode[] {
  const out: PmNode[] = [];
  let last = 0;
  const pushPlain = (plain: string) => {
    if (plain === "") return;
    let from = 0;
    for (const match of plain.matchAll(TAG)) {
      const start = match.index + (match[1]?.length ?? 0);
      if (start > from)
        out.push(withMarks({ type: "text", text: plain.slice(from, start) }, marks));
      const tag = match[2] ?? "";
      out.push(withMarks({ type: "text", text: tag }, [...marks, { type: "tag" }]));
      from = start + tag.length;
    }
    if (from < plain.length) out.push(withMarks({ type: "text", text: plain.slice(from) }, marks));
  };
  for (const match of value.matchAll(LINK_PLACEHOLDER)) {
    pushPlain(value.slice(last, match.index));
    const title = titles[Number(match[1])] ?? "";
    out.push({ type: "wikiLink", attrs: { title, targetId: resolve(title) } });
    last = match.index + match[0].length;
  }
  pushPlain(value.slice(last));
  return out;
}

function inline(
  tokens: Token[] | undefined,
  marks: Mark[],
  titles: string[],
  resolve: ResolveLink,
): PmNode[] {
  return (tokens ?? []).flatMap((token): PmNode[] => {
    const again = (extra: Mark, children: Token[] | undefined) =>
      inline(children, [...marks, extra], titles, resolve);
    switch (token.type) {
      case "text":
        return "tokens" in token && token.tokens
          ? inline(token.tokens, marks, titles, resolve)
          : textNodes(token.text, marks, titles, resolve);
      case "escape":
      case "html": // 生の HTML は文字として入れる
        return textNodes(token.text, marks, titles, resolve);
      case "strong":
        return again({ type: "bold" }, token.tokens);
      case "em":
        return again({ type: "italic" }, token.tokens);
      case "del":
        return again({ type: "strike" }, token.tokens);
      case "codespan":
        return [
          withMarks({ type: "text", text: restoreLinks(token.text, titles) }, [
            ...marks,
            { type: "code" },
          ]),
        ];
      case "br":
        return [{ type: "hardBreak" }];
      case "link":
      case "image": {
        const href = (token as Tokens.Link).href.trim();
        const children =
          token.type === "image"
            ? textNodes(token.text, marks, titles, resolve)
            : inline(token.tokens, marks, titles, resolve);
        if (!SAFE_URL.test(href)) return children;
        return token.type === "image"
          ? children
          : inline(token.tokens, [...marks, { type: "link", attrs: { href } }], titles, resolve);
      }
      default:
        return "text" in token && typeof token.text === "string"
          ? textNodes(token.text, marks, titles, resolve)
          : [];
    }
  });
}

function paragraph(content: PmNode[]): PmNode {
  return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
}

function listItem(item: Tokens.ListItem, titles: string[], resolve: ResolveLink): PmNode {
  const content = item.tokens
    .filter((t) => t.type !== "checkbox")
    .flatMap((t): PmNode[] =>
      t.type === "text"
        ? [paragraph(inline("tokens" in t ? t.tokens : undefined, [], titles, resolve))]
        : blocks([t], titles, resolve),
    );
  // listItem は段落から始まる決まり。
  if (content[0]?.type !== "paragraph") content.unshift({ type: "paragraph" });
  return { type: "listItem", content };
}

function blocks(tokens: Token[], titles: string[], resolve: ResolveLink): PmNode[] {
  return tokens.flatMap((token): PmNode[] => {
    switch (token.type) {
      case "heading":
        return [
          {
            type: "heading",
            attrs: { level: Math.min(Math.max(token.depth, 1), 6) },
            content: inline(token.tokens, [], titles, resolve),
          },
        ];
      case "paragraph":
        return [paragraph(inline(token.tokens, [], titles, resolve))];
      case "code": {
        const language = (token.lang ?? "").trim().split(/\s+/)[0] || null;
        return [
          {
            type: "codeBlock",
            attrs: { language },
            ...(token.text
              ? { content: [{ type: "text", text: restoreLinks(token.text, titles) }] }
              : {}),
          },
        ];
      }
      case "blockquote": {
        const content = blocks(token.tokens ?? [], titles, resolve);
        return [{ type: "blockquote", content: content.length > 0 ? content : [paragraph([])] }];
      }
      case "hr":
        return [{ type: "horizontalRule" }];
      case "list": {
        const items = token.items.map((item: Tokens.ListItem) => listItem(item, titles, resolve));
        return token.ordered
          ? [
              {
                type: "orderedList",
                attrs: { start: typeof token.start === "number" ? token.start : 1 },
                content: items,
              },
            ]
          : [{ type: "bulletList", content: items }];
      }
      case "html":
        return [paragraph(textNodes(token.text.trim(), [], titles, resolve))];
      case "table":
        return [paragraph(textNodes(token.raw.trim(), [], titles, resolve))];
      default:
        return [];
    }
  });
}

export function markdownToNodes(markdown: string, resolve: ResolveLink = () => null): PmNode[] {
  const titles: string[] = [];
  const source = markdown.replace(WIKI_LINK, (_, title: string) => {
    titles.push(title.trim());
    return `${LINK_OPEN}${titles.length - 1}${LINK_CLOSE}`;
  });
  const nodes = blocks(marked.lexer(source), titles, resolve);
  return nodes.length > 0 ? nodes : [{ type: "paragraph" }];
}

function marksToAttributes(marks: PmNode["marks"]): Record<string, unknown> | undefined {
  if (!marks || marks.length === 0) return undefined;
  return Object.fromEntries(marks.map((mark) => [mark.type, mark.attrs ?? {}]));
}

function toYNodes(nodes: readonly PmNode[]): (Y.XmlElement | Y.XmlText)[] {
  const out: (Y.XmlElement | Y.XmlText)[] = [];
  let run: PmNode[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const text = new Y.XmlText();
    text.applyDelta(
      run.map((node) => ({ insert: node.text ?? "", attributes: marksToAttributes(node.marks) })),
    );
    out.push(text);
    run = [];
  };
  for (const node of nodes) {
    if (node.type === "text") {
      run.push(node);
      continue;
    }
    flush();
    const element = new Y.XmlElement(node.type);
    for (const [key, value] of Object.entries(node.attrs ?? {})) {
      if (value !== null && value !== undefined) element.setAttribute(key, value as string);
    }
    const children = toYNodes(node.content ?? []);
    if (children.length > 0) element.insert(0, children);
    out.push(element);
  }
  flush();
  return out;
}

/** 本文の共同編集と同じ形(要素名 = ノード名、属性 = ノードの属性、装飾 = テキストの属性)で末尾に書く。 */
export function fillFragment(fragment: Y.XmlFragment, nodes: readonly PmNode[]): void {
  fragment.insert(fragment.length, toYNodes(nodes));
}
