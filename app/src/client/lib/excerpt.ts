import type { Segment } from "../ui/PageCard";

/** Splits a stored preview into plain text and link segments. / 保存済みプレビューを本文とリンクに分ける。 */
export function parseExcerpt(preview: string): Segment[] {
  const segments: Segment[] = [];
  let offset = 0;
  for (const match of preview.matchAll(
    /\[\[([^\[\]\r\n]+)\]\]|(?<![\p{L}\p{N}_-])#[\p{L}\p{N}_-]+/gu,
  )) {
    if (match.index > offset) {
      segments.push({ kind: "text", text: preview.slice(offset, match.index) });
    }
    segments.push({ kind: "link", text: match[1] ?? match[0] });
    offset = match.index + match[0].length;
  }
  if (offset < preview.length) segments.push({ kind: "text", text: preview.slice(offset) });
  return segments;
}
