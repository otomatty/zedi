const colors = ["#0f7c8c", "#b4531b", "#2b47b9", "#7c3aed"] as const;

function colorIndex(id: string): number {
  let hash = 0;
  for (const character of id) hash = Math.imul(hash, 31) + (character.codePointAt(0) ?? 0);
  return (hash >>> 0) % colors.length;
}

/** Resolves the stable colour token for a note or person. / ノートや人に対応する色トークンを返す。 */
export const colorToken = (id: string): string => `var(--person-${colorIndex(id) + 1})`;

/** Resolves the same palette for networked carets, which take CSS colour values. / 共有カーソル用に色の値を返す。 */
export const personColor = (id: string): string => colors[colorIndex(id)] ?? colors[0];

/** Builds a note's canonical sharing URL path. / ノートの共有 URL のパスを組み立てる。 */
export const noteHome = (id: string): string => `/n/${encodeURIComponent(id)}`;
