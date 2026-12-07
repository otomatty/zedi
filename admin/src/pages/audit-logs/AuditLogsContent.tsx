import { useTranslation } from "react-i18next";
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Badge,
} from "@zedi/ui";
import type { AuditLogEntry } from "@/api/admin";
import { formatDate } from "@/lib/dateUtils";

export interface AuditLogsFilters {
  action?: string;
  from?: string;
  to?: string;
}

interface AuditLogsContentProps {
  logs: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  filters: AuditLogsFilters;
  onFilterChange: (next: AuditLogsFilters) => void;
  error: string | null;
  loading: boolean;
  onPageChange: (page: number) => void;
}

const ANY_ACTION = "__any__";

const KNOWN_ACTION_VALUES = ["user.role.update"] as const;

function formatDiffSummary(
  action: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): string {
  if (action === "user.role.update") {
    const b = (before?.role as string | undefined) ?? "?";
    const a = (after?.role as string | undefined) ?? "?";
    return `role: ${b} → ${a}`;
  }
  const left = before ? JSON.stringify(before) : "—";
  const right = after ? JSON.stringify(after) : "—";
  return `${left} → ${right}`;
}

export function AuditLogsContent({
  logs,
  total,
  page,
  pageSize,
  filters,
  onFilterChange,
  error,
  loading,
  onPageChange,
}: AuditLogsContentProps) {
  const { t } = useTranslation();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const hasPreviousPage = page > 0;
  const hasNextPage = page + 1 < pageCount;
  const rangeStart = total === 0 ? 0 : page * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : page * pageSize + logs.length;

  const handleActionChange = (value: string) => {
    onFilterChange({
      ...filters,
      action: value === ANY_ACTION ? undefined : value,
    });
  };

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-lg font-semibold">{t("audit.title")}</h1>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor="audit-filter-action"
            className="mb-1 block text-xs text-slate-400"
            id="audit-filter-action-label"
          >
            {t("audit.filters.action")}
          </label>
          <Select value={filters.action ?? ANY_ACTION} onValueChange={handleActionChange}>
            <SelectTrigger id="audit-filter-action" aria-labelledby="audit-filter-action-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY_ACTION}>{t("common.all")}</SelectItem>
              {KNOWN_ACTION_VALUES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`audit.actions.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="audit-filter-from" className="mb-1 block text-xs text-slate-400">
            {t("audit.filters.from")}
          </label>
          <Input
            id="audit-filter-from"
            type="datetime-local"
            value={filters.from ?? ""}
            onChange={(e) => onFilterChange({ ...filters, from: e.target.value || undefined })}
          />
        </div>
        <div>
          <label htmlFor="audit-filter-to" className="mb-1 block text-xs text-slate-400">
            {t("audit.filters.to")}
          </label>
          <Input
            id="audit-filter-to"
            type="datetime-local"
            value={filters.to ?? ""}
            onChange={(e) => onFilterChange({ ...filters, to: e.target.value || undefined })}
          />
        </div>
      </div>

      {error && (
        <div className="mt-2 rounded bg-red-900/30 px-3 py-2 text-sm text-red-200">{error}</div>
      )}

      {loading && logs.length === 0 ? (
        <p className="mt-4 text-slate-400">{t("common.loading")}</p>
      ) : logs.length === 0 ? (
        <p className="mt-4 text-slate-400">{t("audit.empty")}</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <Table className="border-border min-w-[720px] rounded border">
              <TableHeader>
                <TableRow className="border-border bg-muted/50 hover:bg-transparent">
                  <TableHead className="px-3 py-2">{t("audit.columns.createdAt")}</TableHead>
                  <TableHead className="px-3 py-2">{t("audit.columns.actor")}</TableHead>
                  <TableHead className="px-3 py-2">{t("audit.columns.action")}</TableHead>
                  <TableHead className="px-3 py-2">{t("audit.columns.target")}</TableHead>
                  <TableHead className="px-3 py-2">{t("audit.columns.diff")}</TableHead>
                  <TableHead className="px-3 py-2">{t("audit.columns.ipAddress")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id} className="border-border align-top">
                    <TableCell className="text-muted-foreground px-3 py-2 whitespace-nowrap">
                      {formatDate(log.createdAt)}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <div className="text-sm">{log.actorEmail ?? "—"}</div>
                      {log.actorName && (
                        <div className="text-muted-foreground text-xs">{log.actorName}</div>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <Badge>{log.action}</Badge>
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <div className="text-sm">{log.targetEmail ?? log.targetId ?? "—"}</div>
                      {log.targetName && (
                        <div className="text-muted-foreground text-xs">{log.targetName}</div>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <details>
                        <summary className="cursor-pointer text-sm">
                          {formatDiffSummary(log.action, log.before, log.after)}
                        </summary>
                        <pre className="text-muted-foreground mt-2 max-w-md overflow-x-auto text-xs">
                          {JSON.stringify({ before: log.before, after: log.after }, null, 2)}
                        </pre>
                      </details>
                    </TableCell>
                    <TableCell className="text-muted-foreground px-3 py-2 text-xs">
                      {log.ipAddress ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            {total > 0
              ? t("common.showingRange", { rangeStart, rangeEnd, total })
              : t("common.showingZero", { total })}
          </p>

          {total > pageSize && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {t("common.page", { page: page + 1, count: pageCount })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onPageChange(page - 1)}
                  disabled={!hasPreviousPage || loading}
                >
                  {t("common.previous")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onPageChange(page + 1)}
                  disabled={!hasNextPage || loading}
                >
                  {t("common.next")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
