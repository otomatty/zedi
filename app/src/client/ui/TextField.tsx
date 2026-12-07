import type { JSX } from "hono/jsx/dom/jsx-runtime";

type TextFieldProps = JSX.IntrinsicElements["input"] & {
  id: string;
  label: string;
  hideLabel?: boolean;
};

export function TextField({
  id,
  label,
  hideLabel,
  type = "text",
  ...input
}: TextFieldProps): JSX.Element {
  return (
    <div class="z-text-field">
      <label for={id} class={hideLabel ? "z-visually-hidden" : undefined}>
        {label}
      </label>
      <input {...input} class="z-text-field-input" id={id} type={type} />
    </div>
  );
}
