export interface ListItem {
  id: string;
  label: string;
}

// 前方一致を部分一致より先に並べる。
export function filterItems<T extends ListItem>(
  items: readonly T[],
  query: string,
  limit = 50,
): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return items.slice(0, limit);
  const prefix: T[] = [];
  const contains: T[] = [];
  for (const item of items) {
    const label = item.label.toLowerCase();
    if (label.startsWith(needle)) prefix.push(item);
    else if (label.includes(needle)) contains.push(item);
  }
  return [...prefix, ...contains].slice(0, limit);
}

// 両端で折り返す。空なら -1。
export function moveActive(index: number, delta: number, length: number): number {
  if (length === 0) return -1;
  return (((index + delta) % length) + length) % length;
}
