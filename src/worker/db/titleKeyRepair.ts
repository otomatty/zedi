/** scripts/repairTitleKeys.mjs が使う。Worker 自身は使わない。Node が拡張子なしの相対 import を解決できないため、正規化は引数で受け取る。 */

export interface TitleKeyRow {
  id: string;
  title: string;
  title_key: string;
}

/**
 * JS の normalizePageKey とずれうる行だけ。0006 は SQLite の lower/trim で埋めたので、
 * ASCII の表示可能文字(半角スペース〜~)だけのタイトルならずれない。それ以外と、キーが空・食い違う行を読む。
 */
export const titleKeyCandidatesSql =
  "SELECT id, title, title_key FROM pages WHERE title GLOB '*[^ -~]*' OR title_key <> lower(trim(title)) ORDER BY seq";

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
