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

/** Shows a sync state with a label and a distinct marker shape. / 同期状態をラベルと形の異なる印で示す。 */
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
