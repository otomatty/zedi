/** scripts/repairTitleKeys.mjs が使う。Worker 自身は使わない。Node が拡張子なしの相対 import を解決できないため、正規化は引数で受け取る。 */

export interface TitleKeyRow {
  id: string;
  title: string;
  title_key: string;
}

export interface TitleKeyCandidate extends TitleKeyRow {
  seq: number;
}

/**
 * JS の normalizePageKey とずれうる行だけ。0006 は SQLite の lower/trim で埋めたので、
 * ASCII の表示可能文字(半角スペース〜~)だけのタイトルならずれない。それ以外と、キーが空・食い違う行を読む。
 * wrangler の出力には上限(execFileSync の maxBuffer)があるので、seq を下限にして limit 件ずつ読む。
 */
export function titleKeyCandidatesSql(afterSeq: number, limit: number): string {
  if (!Number.isSafeInteger(afterSeq) || afterSeq < 0)
    throw new RangeError("afterSeq must be a non-negative integer");
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new RangeError("limit must be a positive integer");
  return `SELECT seq, id, title, title_key FROM pages WHERE (title GLOB '*[^ -~]*' OR title_key <> lower(trim(title))) AND seq > ${afterSeq} ORDER BY seq LIMIT ${limit}`;
}

/** seq は増える一方なので、読んでいる間に行が増えても取りこぼしも重複もない。 */
export async function collectTitleKeyCandidates(
  readPage: (afterSeq: number, limit: number) => TitleKeyCandidate[] | Promise<TitleKeyCandidate[]>,
  limit: number,
): Promise<TitleKeyCandidate[]> {
  const all: TitleKeyCandidate[] = [];
  let afterSeq = 0;
  for (;;) {
    const page = await readPage(afterSeq, limit);
    if (page.length === 0) return all;
    all.push(...page);
    if (page.length < limit) return all;
    afterSeq = (page[page.length - 1] as TitleKeyCandidate).seq;
  }
}

/** 制御文字は char() でつなぎ、改行や NUL が SQL の文面を壊さないようにする。 */
function literal(value: string): string {
  const parts: string[] = [];
  let text = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) as number;
    if (code < 0x20 || code === 0x7f) {
      if (text) parts.push(`'${text}'`);
      text = "";
      parts.push(`char(${code})`);
    } else {
      text += ch === "'" ? "''" : ch;
    }
  }
  if (text || parts.length === 0) parts.push(`'${text}'`);
  return parts.join(" || ");
}

/** 読んだあとにタイトルが変わった行は WHERE に合わず何もしない。 */
export function repairTitleKeyStatements(
  rows: readonly TitleKeyRow[],
  normalizePageKey: (title: string) => string,
): string[] {
  const statements: string[] = [];
  for (const { id, title, title_key } of rows) {
    const key = normalizePageKey(title);
    if (key === title_key) continue;
    statements.push(
      `UPDATE pages SET title_key = ${literal(key)} WHERE id = ${literal(id)} AND title = ${literal(title)};`,
    );
  }
  return statements;
}
