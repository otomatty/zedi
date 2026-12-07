import { forwardRef } from "react";
import { SlashMenuRows } from "./SlashMenuRows";
import type { SlashSuggestionHandle } from "./slashSuggestionHandle";
import { useSlashSuggestionMenu } from "./useSlashSuggestionMenu";
import type { SlashSuggestionMenuProps } from "./slashSuggestionMenuProps";

export type { SlashSuggestionMenuProps };

export const SlashSuggestionMenu = forwardRef<SlashSuggestionHandle, SlashSuggestionMenuProps>(
  (props, ref) => {
    const { t, items, listRef, selectedIndex, selectItem } = useSlashSuggestionMenu(props, ref);

    if (items.length === 0) {
      return (
        <div className="shadow-elevated animate-fade-in border-border bg-popover min-w-[240px] overflow-hidden rounded-lg border">
          <div className="text-muted-foreground px-3 py-2 text-sm">
            {t("editor.slashNoResults")}
          </div>
        </div>
      );
    }

    return (
      <div className="shadow-elevated animate-fade-in border-border bg-popover max-w-[min(420px,90vw)] min-w-[240px] overflow-hidden rounded-lg border">
        <div
          ref={listRef}
          className="max-h-[320px] overflow-y-auto p-1"
          role="listbox"
          aria-label={t("editor.slashMenuAriaLabel")}
        >
          <SlashMenuRows
            items={items}
            selectedIndex={selectedIndex}
            onSelectIndex={selectItem}
            t={t}
          />
        </div>
      </div>
    );
  },
);

SlashSuggestionMenu.displayName = "SlashSuggestionMenu";
