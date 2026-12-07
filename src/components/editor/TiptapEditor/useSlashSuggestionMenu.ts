import {
  useState,
  useEffect,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  type Ref,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import {
  filterSlashCommandItems,
  slashCommandItems,
  type SlashCommandItem,
} from "./slashCommandItems";
import { handleSlashSuggestionMenuKeyDown } from "./slashSuggestionMenuKeyDown";
import type { SlashSuggestionHandle } from "./slashSuggestionHandle";
import { useSlashMenuScrollEffects } from "./useSlashMenuScrollEffects";
import type { SlashSuggestionMenuProps } from "./slashSuggestionMenuProps";

export type { SlashSuggestionMenuProps };

export interface UseSlashSuggestionMenuResult {
  t: (key: string) => string;
  items: SlashCommandItem[];
  listRef: RefObject<HTMLDivElement | null>;
  selectedIndex: number;
  selectItem: (index: number) => void;
}

export function useSlashSuggestionMenu(
  props: SlashSuggestionMenuProps,
  ref: Ref<SlashSuggestionHandle>,
): UseSlashSuggestionMenuResult {
  const { editor, query, range, onClose } = props;
  const { t } = useTranslation();
  const [rawSelectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo(
    () => filterSlashCommandItems([...slashCommandItems], query, editor, t),
    [query, editor, t],
  );

  useEffect(() => {
    queueMicrotask(() => setSelectedIndex(0));
  }, [query]);

  // Clamp when the list shrinks, so the selection never points past the last row.
  const selectedIndex = items.length === 0 ? 0 : Math.min(rawSelectedIndex, items.length - 1);

  const selectItem = useCallback(
    (index: number) => {
      const item = items[index];
      if (!item) return;
      item.action(editor, range);
      onClose();
    },
    [items, editor, range, onClose],
  );

  useSlashMenuScrollEffects(listRef, selectedIndex);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown: (event: KeyboardEvent) =>
        handleSlashSuggestionMenuKeyDown(
          event,
          { itemsLength: items.length, selectedIndex },
          { setSelectedIndex, selectItem, onClose },
        ),
    }),
    [items.length, onClose, selectItem, selectedIndex],
  );

  return { t, items, listRef, selectedIndex, selectItem };
}
