import type { HtmlEscapedString } from "hono/utils/html";
import { Icon, type IconName } from "../ui/Icon";

export interface SuggestionDetail {
  icon?: IconName;
  hint?: string;
}

export function SuggestionList<I>(props: {
  items: readonly I[];
  active: number;
  label: (item: I) => string;
  empty: string;
  detail?: (item: I) => SuggestionDetail;
  onPick: (index: number) => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  if (props.items.length === 0) return <p class="suggestion-empty">{props.empty}</p>;
  return (
    <ul role="listbox" class="suggestion-list">
      {props.items.map((item, index) => {
        const { icon, hint } = props.detail?.(item) ?? {};
        return (
          <li
            role="option"
            aria-selected={index === props.active ? "true" : "false"}
            class={icon || hint ? "suggestion-option with-detail" : "suggestion-option"}
            // mousedown keeps focus in the editor; click would blur it first.
            onMouseDown={(e: MouseEvent) => (e.preventDefault(), props.onPick(index))}
          >
            {icon && <Icon name={icon} />}
            {props.label(item)}
            {hint && <small>{hint}</small>}
          </li>
        );
      })}
    </ul>
  );
}
