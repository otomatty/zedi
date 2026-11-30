import type { JSX } from "hono/jsx/dom/jsx-runtime";
import "./Chip.css";

type ChipProps = {
  label: string;
  count?: number;
} & (
  | { pressed: boolean; onClick: (event: MouseEvent) => void; tone?: never }
  | { pressed?: never; onClick?: never; tone?: "filled" | "excluded" }
);

/** Renders a filter or an informational chip. / 絞り込みや情報表示のチップ。 */
export function Chip({ label, count, pressed, onClick, tone = "filled" }: ChipProps): JSX.Element {
  const content = (
    <>
      {label}
      {count !== undefined && <span class="z-chip-count">{count}</span>}
    </>
  );
  return pressed === undefined ? (
    <span class={`z-chip z-chip-static z-chip-static-${tone}`}>{content}</span>
  ) : (
    <button type="button" class="z-chip" aria-pressed={pressed.toString()} onClick={onClick}>
      {content}
    </button>
  );
}
