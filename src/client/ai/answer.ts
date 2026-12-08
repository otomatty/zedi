import type { ConnectionsResponse } from "../../shared/types";

const normalizePageKey = (value: string): string => value.trim().toLowerCase();

export const DRAFT_MARKER = "===下書き===";
export const MARK_OPEN = "";
export const MARK_CLOSE = "";
export const TITLE_MAX = 200;

export type AnswerPart = { text: string } | { ns: number[] };

/** 引用の印は文章の中の位置を保てるよう、私用領域の文字で挟んで文章に入れる。 */
export const composeText = (parts: readonly AnswerPart[]): string =>
  parts
    .map((part) => ("text" in part ? part.text : `${MARK_OPEN}${part.ns.join(",")}${MARK_CLOSE}`))
    .join("");

export const stripMarks = (text: string): string =>
  text.replaceAll(new RegExp(`${MARK_OPEN}[\\d,]*${MARK_CLOSE}`, "g"), "");

const MARKER_LINE = new RegExp(`^[ \\t]*${DRAFT_MARKER}[ \\t]*$`, "m");

export function splitAnswer(
  text: string,
  streaming: boolean,
): { reply: string; draft: string | null } {
  const found = MARKER_LINE.exec(text);
  if (found) {
    return {
      reply: text.slice(0, found.index).trimEnd(),
      draft: text.slice(found.index + found[0].length).trimStart(),
    };
  }
  if (streaming) {
    // 区切りの行を書いている途中の「===下」が一瞬見えないようにする。
    const lineStart = text.lastIndexOf("\n") + 1;
    const tail = text.slice(lineStart).trimEnd();
    if (tail !== "" && DRAFT_MARKER.startsWith(tail)) {
      return { reply: text.slice(0, lineStart).trimEnd(), draft: null };
    }
  }
  return { reply: text, draft: null };
}

/** UTF-16 で max 単位以内に切る。サロゲートペアは割らない。 */
export function cutUnits(text: string, max: number): string {
  let out = "";
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out;
}

const PREVIOUS_REQUEST_MAX = 2_000;
const PREVIOUS_ANSWER_MAX = 8_000;

/** 続けての依頼に付ける直前のターン。引用の印は除き、長い答えは末尾側を残す。 */
export function previousTurn(turn: {
  request: string;
  parts: readonly AnswerPart[];
}): { request: string; answer: string } | undefined {
  const answer = stripMarks(composeText(turn.parts)).trim();
  const request = turn.request.trim();
  if (answer === "" || request === "") return undefined;
  let tail = answer.slice(-PREVIOUS_ANSWER_MAX);
  const code = tail.charCodeAt(0);
  if (tail.length < answer.length && code >= 0xdc00 && code <= 0xdfff) tail = tail.slice(1);
  return { request: cutUnits(request, PREVIOUS_REQUEST_MAX), answer: tail };
}

export function draftInfo(draft: string): { title: string; lines: number; links: number } {
  const plain = stripMarks(draft);
  const lines = plain.split(/\r?\n/).filter((line) => line.trim() !== "");
  const first = lines[0]?.replace(/^#+\s*/, "").trim();
  const links = new Set([...plain.matchAll(/\[\[([^[\]\n]+)\]\]/g)].map((m) => m[1]));
  return {
    title: first ? cutUnits(first, TITLE_MAX) : "無題",
    lines: lines.length,
    links: links.size,
  };
}

/** 先頭の `# タイトル` の行を除いた本文。ページ名は別に持つ。 */
export function draftBody(draft: string): string {
  const lines = stripMarks(draft).split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim() !== "");
  return lines
    .slice(first + 1)
    .join("\n")
    .trim();
}

/** 根拠にした今のページの行ごとの引用番号。`to` は含まない。 */
export function citedLines(
  cites: readonly { n: number; pageId: string | null; from: number; to: number }[],
  pageId: string,
): { line: number; ns: number[] }[] {
  const byLine = new Map<number, number[]>();
  for (const cite of cites) {
    if (cite.pageId !== pageId) continue;
    for (let line = cite.from; line < cite.to; line += 1) {
      byLine.set(line, [...(byLine.get(line) ?? []), cite.n]);
    }
  }
  return [...byLine].sort(([a], [b]) => a - b).map(([line, ns]) => ({ line, ns }));
}

/** つながるページの名前からページ id を引く。`[[名前]]` のリンク先に使う。 */
export function titleResolver(
  connections: ConnectionsResponse | undefined,
): (title: string) => string | null {
  const ids = new Map<string, string>();
  const add = (title: string, id: string | null) => {
    const key = normalizePageKey(title);
    if (id && !ids.has(key)) ids.set(key, id);
  };
  for (const link of connections?.outgoing ?? []) add(link.title, link.pageId);
  for (const group of connections?.groups ?? []) {
    add(group.bridge.title, group.bridge.pageId);
    for (const page of group.pages) add(page.title, page.id);
  }
  for (const page of connections?.backlinks ?? []) add(page.title, page.id);
  return (title) => ids.get(normalizePageKey(title)) ?? null;
}
