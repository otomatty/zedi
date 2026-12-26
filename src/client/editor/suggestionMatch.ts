import type { ResolvedPos } from "@tiptap/pm/model";
import type { SuggestionMatch } from "@tiptap/suggestion";
import { filterSlashItems } from "./slashItems";

const inlineLeaf = "\ufffc";

function textBeforeCursor($position: ResolvedPos): string {
  const { parent, parentOffset } = $position;
  if (parent.type.spec.code || $position.marks().some((mark) => mark.type.spec.code)) return "";
  let text = "";
  parent.forEach((node, offset) => {
    const length = Math.min(node.nodeSize, parentOffset - offset);
    if (length <= 0) return;
    text +=
      node.text !== undefined && !node.marks.some((mark) => mark.type.spec.code)
        ? node.text.slice(0, length)
        : inlineLeaf.repeat(length);
  });
  return text;
}

function matchAt(
  $position: ResolvedPos,
  start: number,
  text: string,
  query: string,
): SuggestionMatch {
  return { range: { from: $position.start() + start, to: $position.pos }, query, text };
}

export function findWikiLinkMatch($position: ResolvedPos): SuggestionMatch {
  const before = textBeforeCursor($position);
  const start = before.lastIndexOf("[[");
  if (start === -1) return null;
  const text = before.slice(start);
  const query = text.slice(2);
  if (query.includes("]]") || query.includes(inlineLeaf)) return null;
  return matchAt($position, start, text, query);
}

export function findSlashMatch($position: ResolvedPos): SuggestionMatch {
  const before = textBeforeCursor($position);
  const start = before.lastIndexOf("/");
  if (start === -1) return null;
  const text = before.slice(start);
  const query = text.slice(1);
  if (/\s/u.test(query) || query.includes(inlineLeaf)) return null;

  const prefix = before.charAt(start - 1);
  const afterSpaceOrStart = prefix === "" || /\s/u.test(prefix);
  if (!afterSpaceOrStart) {
    if (prefix.charCodeAt(0) <= 0x7f) return null;
    if (query && filterSlashItems(query).length === 0) return null;
  }
  return matchAt($position, start, text, query);
}
