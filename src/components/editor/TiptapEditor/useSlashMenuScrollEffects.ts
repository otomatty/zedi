import { useEffect, type RefObject } from "react";

export function useSlashMenuScrollEffects(
  listRef: RefObject<HTMLDivElement | null>,
  selectedIndex: number,
): void {
  useEffect(() => {
    if (!listRef.current) return;
    const buttons = listRef.current.querySelectorAll("button");
    buttons[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }, [listRef, selectedIndex]);
}
