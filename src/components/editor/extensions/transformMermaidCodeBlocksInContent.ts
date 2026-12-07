/** `@tiptap/markdown` はフェンス言語にかかわらず `codeBlock` を生成するため、パース後の JSON を後処理して mermaid ノードに差し替える。 */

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

function isMermaidLanguage(attrs: Record<string, unknown> | undefined): boolean {
  const language = attrs?.language;
  if (typeof language !== "string") return false;
  return language.trim().toLowerCase() === "mermaid";
}

/** mermaid のソースは複数の `text` ノードに分かれることがあるため、`hardBreak` を改行に展開して連結する。 */
function extractCodeText(nodes: NodeJSON[] | undefined): string {
  if (!nodes || nodes.length === 0) return "";
  let result = "";
  for (const node of nodes) {
    if (node.type === "text") {
      result += node.text ?? "";
      continue;
    }
    if (node.type === "hardBreak") {
      result += "\n";
      continue;
    }
    if (node.content && node.content.length > 0) {
      result += extractCodeText(node.content);
    }
  }
  return result;
}

/** 末尾の改行は除去する。子に変更がなければ同一参照を返す（入力は不変）。 */
function transformNode(node: NodeJSON): NodeJSON {
  if ((node.type === "codeBlock" || node.type === "code_block") && isMermaidLanguage(node.attrs)) {
    const code = extractCodeText(node.content).replace(/\n+$/u, "");
    return {
      type: "mermaid",
      attrs: { code },
    };
  }

  const content = node.content;
  if (!content || content.length === 0) {
    return node;
  }

  let changedContent: NodeJSON[] | null = null;
  for (let i = 0; i < content.length; i += 1) {
    const child = content[i];
    const transformed = transformNode(child);
    if (transformed !== child) {
      // 最初の変更を検出した時点で配列を複製し、先行する未変更ノードをコピーする。
      // Lazily clone the array on the first change, preserving prior children.
      if (!changedContent) {
        changedContent = content.slice(0, i);
      }
      changedContent.push(transformed);
    } else if (changedContent) {
      changedContent.push(child);
    }
  }

  return changedContent ? { ...node, content: changedContent } : node;
}

/** 入力は不変。変換対象がなければ同一参照を返す。 */
export function transformMermaidCodeBlocksInContent<T extends NodeJSON>(content: T): T {
  return transformNode(content) as T;
}

export function containsMermaidFence(text: string): boolean {
  return /^[\t ]{0,3}```[\t ]*mermaid\b/im.test(text);
}
