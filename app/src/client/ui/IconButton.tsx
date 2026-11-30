import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Icon, type IconName } from "./Icon";

interface IconButtonProps {
  icon: IconName;
  label: string;
  onClick?: (event: MouseEvent) => void;
  pressed?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  haspopup?: boolean | "true" | "false" | "menu" | "listbox" | "tree" | "grid" | "dialog";
  variant?: "ghost" | "filled" | "round";
}

/** Renders an icon-only action with an accessible name. / 読み上げ用の名前を持つアイコンボタン。 */
export function IconButton({
  icon,
  label,
  onClick,
  pressed,
  disabled,
  expanded,
  haspopup,
  variant = "ghost",
}: IconButtonProps): JSX.Element {
  return (
    <button
      type="button"
      class={`z-icon-button z-icon-button-${variant}`}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed?.toString()}
      aria-expanded={expanded?.toString()}
      aria-haspopup={haspopup?.toString()}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
