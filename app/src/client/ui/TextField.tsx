import type { JSX } from "hono/jsx/dom/jsx-runtime";

type TextFieldProps = JSX.IntrinsicElements["input"] & {
  id: string;
  label: string;
  hideLabel?: boolean;
};

/** Pairs a native input with an optionally visually hidden label. / 入力欄に、視覚的に隠せるラベルを関連付ける。 */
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
