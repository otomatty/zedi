import type { PropsWithChildren } from "hono/jsx/dom";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Icon, type IconName } from "./Icon";

interface ButtonAppearance {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
  icon?: IconName;
}

type ButtonProps = PropsWithChildren<ButtonAppearance & JSX.IntrinsicElements["button"]>;
type LinkButtonProps = PropsWithChildren<ButtonAppearance & { href: string }>;

/** Renders a native action button with an optional leading icon. / 先頭にアイコンを添えられる操作ボタン。 */
export function Button({
  variant = "secondary",
  size = "md",
  icon,
  type = "button",
  children,
  ...attributes
}: ButtonProps): JSX.Element {
  // Hono treats boolean props as HTML flags, whereas ARIA needs the string value.
  for (const name of Object.keys(attributes)) {
    const value = attributes[name];
    if (name.startsWith("aria-") && typeof value === "boolean") attributes[name] = String(value);
  }
  return (
    <button {...attributes} type={type} class={`z-button z-button-${variant} z-button-${size}`}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Renders a navigation link with the same styling as a button. / ボタンと同じ見た目のナビゲーションリンク。 */
export function LinkButton({
  href,
  variant = "secondary",
  size = "md",
  icon,
  children,
}: LinkButtonProps): JSX.Element {
  return (
    <a href={href} class={`z-button z-button-${variant} z-button-${size}`}>
      {icon && <Icon name={icon} />}
      {children}
    </a>
  );
}
