import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Icon, type IconName } from "./Icon";

interface ToggleGroupProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: IconName; iconOnly?: boolean }[];
  onChange: (value: T) => void;
}

/** Lets users switch between labelled, mutually exclusive options. / ラベル付きの選択肢を切り替える。 */
export function ToggleGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: ToggleGroupProps<T>): JSX.Element {
  return (
    <div class="z-toggle-group" role="group" aria-label={label}>
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            class="z-toggle-option"
            aria-pressed={pressed.toString()}
            aria-label={option.iconOnly ? option.label : undefined}
            onClick={() => {
              if (!pressed) onChange(option.value);
            }}
          >
            {option.icon && <Icon name={option.icon} />}
            {!option.iconOnly && option.label}
          </button>
        );
      })}
    </div>
  );
}
