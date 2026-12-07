/** D1 は 1 文あたりのバインドパラメータが最大 100。 */
export const D1_MAX_BOUND_PARAMS = 100;

export function chunkForParams<T>(
  rows: readonly T[],
  columnsPerRow: number,
  maxParams = D1_MAX_BOUND_PARAMS,
): T[][] {
  if (columnsPerRow < 1 || columnsPerRow > maxParams) {
    throw new RangeError(`columnsPerRow must be between 1 and ${maxParams}`);
  }
  const perChunk = Math.floor(maxParams / columnsPerRow);
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += perChunk) chunks.push(rows.slice(i, i + perChunk));
  return chunks;
}
