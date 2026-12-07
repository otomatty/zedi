export interface D1Cost {
  rowsRead: number;
  rowsWritten: number;
  durationMs: number;
}

export const newCost = (): D1Cost => ({ rowsRead: 0, rowsWritten: 0, durationMs: 0 });

export function addCost(
  cost: D1Cost,
  meta: { rows_read?: number; rows_written?: number; duration?: number },
): void {
  cost.rowsRead += meta.rows_read ?? 0;
  cost.rowsWritten += meta.rows_written ?? 0;
  cost.durationMs += meta.duration ?? 0;
}

/** `first()` は `meta` を返さないため。 */
export async function firstWithCost<T>(
  statement: D1PreparedStatement,
  cost?: D1Cost,
): Promise<T | null> {
  const result = await statement.all<T>();
  if (cost) addCost(cost, result.meta);
  return result.results[0] ?? null;
}
