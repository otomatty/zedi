import type { Dispatch, SetStateAction } from "react";

export interface SlashSuggestionMenuKeyState {
  itemsLength: number;
  selectedIndex: number;
}

export interface SlashSuggestionMenuKeyActions {
  setSelectedIndex: Dispatch<SetStateAction<number>>;
  selectItem: (index: number) => void;
  onClose: () => void;
}

export function handleSlashSuggestionMenuKeyDown(
  event: KeyboardEvent,
  state: SlashSuggestionMenuKeyState,
  actions: SlashSuggestionMenuKeyActions,
): boolean {
  if (event.key === "Escape") {
    event.preventDefault();
    actions.onClose();
    return true;
  }
  if (state.itemsLength === 0) return false;

  // Move from the index on screen (already clamped to the list), wrapping at both ends.
  const current = state.selectedIndex;
  if (event.key === "ArrowUp") {
    event.preventDefault();
    actions.setSelectedIndex(current <= 0 ? state.itemsLength - 1 : current - 1);
    return true;
  }

  if (event.key === "ArrowDown") {
    event.preventDefault();
    actions.setSelectedIndex(current >= state.itemsLength - 1 ? 0 : current + 1);
    return true;
  }

  if (event.key === "Enter") {
    event.preventDefault();
    actions.selectItem(state.selectedIndex);
    return true;
  }

  return false;
}
