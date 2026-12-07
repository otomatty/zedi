import { adminFetch, getErrorMessage } from "./client";

export type LintRule =
  | "orphan"
  | "ghost_many"
  | "title_similar"
  | "conflict"
  | "broken_link"
  | "stale";

export type LintSeverity = "info" | "warn" | "error";

export interface LintFindingItem {
  id: string;
  rule: LintRule;
  severity: LintSeverity;
  page_ids: string[];
  detail: Record<string, unknown>;
  created_at: string;
  resolved_at?: string | null;
}

export interface LintRunSummaryItem {
  rule: LintRule;
  count: number;
}

export async function runLint(): Promise<{ summary: LintRunSummaryItem[]; total: number }> {
  const res = await adminFetch("/api/lint/run", { method: "POST" });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to run lint"));
  }
  return res.json();
}

export async function getLintFindings(): Promise<{
  findings: LintFindingItem[];
  total: number;
}> {
  const res = await adminFetch("/api/lint/findings");
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch lint findings"));
  }
  return res.json();
}

export async function resolveLintFinding(id: string): Promise<{ finding: LintFindingItem }> {
  const res = await adminFetch(`/api/lint/findings/${encodeURIComponent(id)}/resolve`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to resolve finding"));
  }
  return res.json();
}
