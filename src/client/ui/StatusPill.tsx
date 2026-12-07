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
}

export function StatusPill({
  status,
  label = statusLabels[status],
  testId,
}: StatusPillProps): JSX.Element {
  return (
    <span class="z-status-pill" data-status={status} data-testid={testId}>
      <span class="z-status-marker" aria-hidden="true">
        {status === "error" && "!"}
      </span>
      {label}
    </span>
  );
}
