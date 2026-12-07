/** `@tiptap/markdown` は `[[...]]` をプレーンテキストとして扱うため、パース後の JSON を後処理して `wikiLink` マークを付ける。 */

/** `g` フラグ付きの共有インスタンスは `lastIndex` を持つため、`matchAll` で列挙するか新しい `RegExp` を作って使うこと。 */
export const WIKI_LINK_TEXT_REGEX = /\[\[([^[\]]+)\]\]/g;

const WIKI_LINK_TEXT_TEST_REGEX = /\[\[([^[\]]+)\]\]/;

export function containsWikiLinkPattern(text: string): boolean {
  return WIKI_LINK_TEXT_TEST_REGEX.test(text);
}

interface MarkJSON {
  type: string;
  attrs?: Record<string, unknown>;
}

interface NodeJSON {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: MarkJSON[];
  content?: NodeJSON[];
}

function splitTextNodeByWikiLinks(node: NodeJSON): NodeJSON[] {
  const text = node.text ?? "";
  if (!text || !containsWikiLinkPattern(text)) {
    return [node];
  }

  const result: NodeJSON[] = [];
  let cursor = 0;

  for (const match of text.matchAll(WIKI_LINK_TEXT_REGEX)) {
    const raw = match[1] ?? "";
    const title = raw.trim();
    const start = match.index ?? 0;
    const end = start + match[0].length;

    // 空タイトルは変換せずスキップ（プレーンテキストのまま残す）
    // Empty titles are skipped; the literal `[[   ]]` stays as plain text
    if (!title) {
      continue;
    }

    // マッチ前のプレーン部分を追加
    // Push the plain prefix before the match (if any)
    if (start > cursor) {
      result.push(buildTextNode(text.slice(cursor, start), node.marks));
    }

    // Wikiリンクマーク付きノードを追加する。
    // 表示テキストは `[[ ... ]]` を含む原文（match[0]）をそのまま保持し、
    // マークの `attrs.title` にはトリム済みタイトルを格納する。
    // これにより、再シリアライズ時や Markdown 出力時にも記法が失われない。
    //
    // Push the wiki-linked text node. The displayed text keeps the original
    // `[[ ... ]]` syntax (match[0]) so that re-serialisation / markdown output
    // preserves the wiki link notation, while `attrs.title` holds the trimmed title.
    const wikiMark: MarkJSON = {
      type: "wikiLink",
      attrs: { title, exists: false, referenced: false },
    };
    result.push(buildTextNode(match[0], mergeMarks(node.marks, wikiMark)));

    cursor = end;
  }

  // 末尾のプレーン部分
  // Trailing plain tail (if any)
  if (cursor < text.length) {
    result.push(buildTextNode(text.slice(cursor), node.marks));
  }

  // マッチはしたが全て空タイトルだった場合は元のノードを維持
  // If all matches had empty titles, keep the original node
  if (result.length === 0) {
    return [node];
  }

  return result;
}

function buildTextNode(text: string, marks?: MarkJSON[]): NodeJSON {
  const node: NodeJSON = { type: "text", text };
  if (marks && marks.length > 0) {
    node.marks = marks.map((mark) => ({ ...mark }));
  }
  return node;
}

function mergeMarks(existing: MarkJSON[] | undefined, extra: MarkJSON): MarkJSON[] {
  if (!existing || existing.length === 0) {
    return [extra];
  }
  return [...existing, extra];
}

function isCodeContainerType(type: string): boolean {
  return type === "codeBlock" || type === "code_block";
}

function transformNode(node: NodeJSON): NodeJSON {
  if (node.type === "text") {
    // テキストノードはここでは単独では分割できない（親の content 配列で差し替える必要あり）
    // Text node splitting is handled by the parent via transformChildren.
    return node;
  }

  if (!node.content || node.content.length === 0) {
    return node;
  }

  const newContent: NodeJSON[] = [];
  for (const child of node.content) {
    const isLiteralCodeText =
      child.type === "text" &&
      (isCodeContainerType(node.type) || child.marks?.some((mark) => mark.type === "code"));
    if (child.type === "text" && !isLiteralCodeText) {
      newContent.push(...splitTextNodeByWikiLinks(child));
    } else {
      newContent.push(transformNode(child));
    }
  }

  return { ...node, content: newContent };
}

export function transformWikiLinksInContent<T extends NodeJSON>(content: T): T {
  // 入力を不変に保つためディープクローン
  // Deep-clone to keep the input immutable
  const cloned = JSON.parse(JSON.stringify(content)) as T;
  return transformNode(cloned) as T;
}
