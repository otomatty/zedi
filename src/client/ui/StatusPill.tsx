import type { JSX } from "hono/jsx/dom/jsx-runtime";
const statusLabels = {
  synced: "同期済み",
  connecting: "接続中",
  local: "この端末に保存",
  error: "作れませんでした",
};

interface StatusPillProps {
  status: keyof typeof statusLabels;
  label?: string;
  testId?: string;
  quiet?: boolean;
}

export function StatusPill({
  status,
  label = statusLabels[status],
  testId,
  quiet,
}: StatusPillProps): JSX.Element {
  const quietSynced = quiet && status === "synced";
  return (
    <span
      class="z-status-pill"
      data-status={status}
      data-testid={testId}
      data-quiet={quietSynced ? "true" : undefined}
      title={quietSynced ? label : undefined}
    >
      <span class="z-status-marker" aria-hidden="true">
        {status === "error" && "!"}
      </span>
      {quietSynced ? <span class="z-visually-hidden">{label}</span> : label}
    </span>
  );
}
