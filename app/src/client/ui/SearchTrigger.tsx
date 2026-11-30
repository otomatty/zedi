import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Icon } from "./Icon";
import { Kbd } from "./Kbd";

interface SearchTriggerProps {
  placeholder?: string;
  shortcut?: string;
  onOpen: () => void;
}

/** Opens search from a button styled as a field. / 検索欄の見た目をしたボタンで検索を開く。 */
export function SearchTrigger({
  placeholder = "ページ・本文・コマンドを探す",
  shortcut = "⌘K",
  onOpen,
}: SearchTriggerProps): JSX.Element {
  return (
    <button type="button" class="z-search-trigger" onClick={onOpen}>
      <Icon name="search" />
      <span class="z-search-placeholder">{placeholder}</span>
      <Kbd>{shortcut}</Kbd>
    </button>
  );
}
