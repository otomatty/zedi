interface ChipProps {
  label: string;
  count?: number;
  pressed: boolean;
  onClick: (event: MouseEvent) => void;
}

/** Renders a pressed or unpressed filter chip. / 選択状態を持つ絞り込み用のチップ。 */
export function Chip({ label, count, pressed, onClick }: ChipProps) {
  return (
    <button type="button" class="z-chip" aria-pressed={pressed.toString()} onClick={onClick}>
      {label}
      {count !== undefined && <span class="z-chip-count">{count}</span>}
    </button>
  );
}
