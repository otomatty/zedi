const colors = ["#0f7c8c", "#b4531b", "#2b47b9", "#7c3aed"] as const;

function colorIndex(id: string): number {
  let hash = 0;
  for (const character of id) hash = Math.imul(hash, 31) + (character.codePointAt(0) ?? 0);
  return (hash >>> 0) % colors.length;
}

export const colorToken = (id: string): string => `var(--person-${colorIndex(id) + 1})`;

/** 選ばれた色があればそれ、なければ id から決まる色。 */
export const noteColorToken = ({ id, color }: { id: string; color: number | null }): string =>
  color === null ? colorToken(id) : `var(--person-${color})`;

export const noteInitial = (title: string): string => [...title.trim()][0] ?? "";

// 共有カーソル用。CSS の色の値が必要。
export const personColor = (id: string): string => colors[colorIndex(id)] ?? colors[0];

export const noteHome = (id: string): string => `/n/${encodeURIComponent(id)}`;
