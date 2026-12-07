import * as Y from "yjs";

/**
 * 削除済みのデスクトップ版の内容が古いスナップショットに残るため、プレビューでは Web 版のノードに変換する。
 */
const FILE_REFERENCE_MARK = /^fileReference(--.+)?$/;

const stringAttr = (el: Y.XmlElement, name: string): string => {
  const value = el.getAttribute(name) as unknown;
  return typeof value === "string" ? value : "";
};

const plainTextOf = (el: Y.XmlElement): string =>
  el
    .toArray()
    .map((child) =>
      child instanceof Y.XmlText
        ? (child.toDelta() as Array<{ insert?: unknown }>)
            .map((op) => (typeof op.insert === "string" ? op.insert : ""))
            .join("")
        : "",
    )
    .join("");

const textBlock = (type: string, text: string, attrs?: Record<string, unknown>) => ({
  type,
  ...(attrs ? { attrs } : {}),
  ...(text ? { content: [{ type: "text", text }] } : {}),
});

function desktopOnlyReplacement(el: Y.XmlElement): Record<string, unknown>[] | null {
  if (el.nodeName === "executableCodeBlock") {
    const output = [
      stringAttr(el, "stdout"),
      stringAttr(el, "stderr"),
      stringAttr(el, "errorMessage"),
    ]
      .filter((part) => part !== "")
      .join("\n");
    const code = textBlock("codeBlock", plainTextOf(el), {
      language: stringAttr(el, "language") || "bash",
    });
    return output ? [code, textBlock("codeBlock", output, { language: "text" })] : [code];
  }
  if (el.nodeName === "mcpResource") {
    const label = ["MCP:", stringAttr(el, "server"), stringAttr(el, "resource")]
      .filter(Boolean)
      .join(" ");
    const content = stringAttr(el, "resolvedContent");
    const paragraph = textBlock("paragraph", label);
    return content
      ? [paragraph, textBlock("codeBlock", content, { language: "text" })]
      : [paragraph];
  }
  return null;
}

function blockNodesOf(child: Y.XmlElement | Y.AbstractType<unknown>): Record<string, unknown>[] {
  if (child instanceof Y.XmlElement) {
    const replacement = desktopOnlyReplacement(child);
    if (replacement) return replacement;
  }
  const node = yXmlElementToJson(child);
  return node ? [node] : [];
}

/**
 * ルート直下の XmlText は、フラグメントにブロックが必須なので paragraph で包む。
 */
export function yXmlFragmentToTiptapJson(fragment: Y.XmlFragment): Record<string, unknown> {
  const children: Record<string, unknown>[] = [];
  for (let i = 0; i < fragment.length; i++) {
    const child = fragment.get(i);
    if (child instanceof Y.XmlText) {
      const inlines = textToInlineNodes(child);
      if (inlines.length > 0) {
        children.push({ type: "paragraph", content: inlines });
      }
    } else {
      children.push(...blockNodesOf(child));
    }
  }
  return { type: "doc", content: children.length > 0 ? children : [{ type: "paragraph" }] };
}

/**
 * XmlText がブロック要素の子のときは inline(text ノード)の配列を返し、親の `content` にそのままマージする。
 */
export function yXmlElementToJson(
  element: Y.XmlElement | Y.XmlText | Y.AbstractType<unknown>,
): Record<string, unknown> | null {
  if (element instanceof Y.XmlText) {
    const inlines = textToInlineNodes(element);
    if (inlines.length === 0) return null;
    return { type: "paragraph", content: inlines };
  }
  if (element instanceof Y.XmlElement) {
    const nodeName = element.nodeName;
    const attrs = element.getAttributes();
    const children: Record<string, unknown>[] = [];

    for (let i = 0; i < element.length; i++) {
      const child = element.get(i);
      if (child instanceof Y.XmlText) {
        const inlines = textToInlineNodes(child);
        for (const inline of inlines) {
          children.push(inline);
        }
      } else {
        children.push(...blockNodesOf(child));
      }
    }

    const result: Record<string, unknown> = { type: nodeName };
    if (Object.keys(attrs).length > 0) result.attrs = attrs;
    if (children.length > 0) result.content = children;
    return result;
  }
  return null;
}

export function textToInlineNodes(text: Y.XmlText): Record<string, unknown>[] {
  const delta = text.toDelta();
  if (!delta || delta.length === 0) return [];

  return delta.map((op: { insert?: string; attributes?: Record<string, unknown> }) => {
    const mark: Record<string, unknown> = { type: "text", text: op.insert ?? "" };
    if (op.attributes) {
      mark.marks = Object.entries(op.attributes)
        .filter(([type, v]) => v && !FILE_REFERENCE_MARK.test(type))
        .map(([type, attrs]) => {
          if (typeof attrs === "boolean") return { type };
          return { type, attrs };
        });
    }
    return mark;
  });
}
