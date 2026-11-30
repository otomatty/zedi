const statusLabels = {
  synced: "同期済み",
  connecting: "接続中",
  local: "この端末に保存",
  error: "作れませんでした",
};

interface StatusPillProps {
  status: keyof typeof statusLabels;
  label?: string;
}

/** Shows a sync state with a label and a distinct marker shape. / 同期状態をラベルと形の異なる印で示す。 */
export function StatusPill({ status, label = statusLabels[status] }: StatusPillProps) {
  return (
    <span class="z-status-pill" data-status={status}>
      <span class="z-status-marker" aria-hidden="true">
        {status === "error" && "!"}
      </span>
      {label}
    </span>
  );
}
