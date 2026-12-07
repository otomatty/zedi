/** FTS5 trigram が照合できる最短の語長。 */
const MIN_TRIGRAM_CHARS = 3;
const MAX_TERMS = 8;

/** 3 文字以上は FTS5 の MATCH、それ未満は trigram で拾えないので LIKE(`\\` でエスケープ)。 */
export interface SearchPlan {
  match: string | null;
  likes: string[];
}

const quoteFtsTerm = (term: string) => `"${term.replaceAll('"', '""')}"`;
const escapeLike = (term: string) => term.replace(/[\\%_]/g, (c) => `\\${c}`);

/** 空白区切りの語を AND で扱う。 */
export function buildSearchPlan(query: string): SearchPlan | null {
  const terms = [...new Set(query.trim().split(/\s+/u).filter(Boolean))].slice(0, MAX_TERMS);
  if (terms.length === 0) return null;
  const long = terms.filter((t) => [...t].length >= MIN_TRIGRAM_CHARS);
  const short = terms.filter((t) => [...t].length < MIN_TRIGRAM_CHARS);
  return {
    match: long.length > 0 ? long.map(quoteFtsTerm).join(" ") : null,
    likes: short.map((t) => `%${escapeLike(t)}%`),
  };
}
