import type { HtmlEscapedString } from "hono/utils/html";
import { useEffect, useId, useMemo, useRef, useState, type Child } from "hono/jsx/dom";
import { filterItems, moveActive, type ListItem } from "../lib/listbox";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { Icon, type IconName } from "./Icon";
import { Kbd } from "./Kbd";
import "./CommandPalette.css";

interface PaletteItem extends ListItem {
  icon?: IconName;
  snippet?: string;
  command?: boolean;
}

/** Props of the command palette. / コマンドパレットのプロパティ。 */
export interface CommandPaletteProps<T extends PaletteItem> {
  open: boolean;
  items: readonly T[];
  placeholder?: string;
  noteTitle?: string;
  showPreview?: boolean;
  offline?: boolean;
  message?: string;
  /** Set to false when `items` are already filtered by the server (e.g. full-text search). */
  filterLocally?: boolean;
  onQueryChange?(query: string): void;
  onSelect(item: T): void;
  onClose(): void;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{text}</>;
  const literal = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts: Child[] = [];
  let end = 0;
  for (const match of text.matchAll(new RegExp(literal, "giu"))) {
    parts.push(text.slice(end, match.index), <mark key={match.index}>{match[0]}</mark>);
    end = match.index + match[0].length;
  }
  parts.push(text.slice(end));
  return <>{parts}</>;
}

/**
 * Keyboard-first command palette built on a native dialog and a combobox/listbox.
 * ネイティブダイアログと combobox/listbox によるキーボード操作のパレット。
 */
export function CommandPalette<T extends PaletteItem>(
  props: CommandPaletteProps<T>,
): HtmlEscapedString | Promise<HtmlEscapedString> {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const baseId = useId();
  const filterLocally = props.filterLocally ?? true;
  const visible = useMemo(
    () => (filterLocally ? filterItems(props.items, query) : props.items),
    [props.items, query, filterLocally],
  );
  const activeIndex = active < visible.length ? active : 0;
  const selected = visible[activeIndex];
  const preview = props.showPreview && selected && !selected.command ? selected : undefined;
  const optionId = (index: number) => `${baseId}-opt-${index}`;
  const activeOptionId = selected ? optionId(activeIndex) : undefined;
  const selectedId = selected?.id;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !props.open) return;
    dialog.showModal();
    inputRef.current?.focus();
    return () => dialog.close();
  }, [props.open]);

  useEffect(() => {
    if (activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [activeOptionId, selectedId]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (visible.length ? moveActive(current, delta, visible.length) : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (selected) props.onSelect(selected);
    }
  };

  const renderOption = (item: T, index: number) => (
    <div
      key={item.id}
      id={optionId(index)}
      role="option"
      aria-label={item.label}
      aria-selected={index === activeIndex ? "true" : "false"}
      class={item.command ? "palette-command" : "palette-option"}
      onMouseMove={() => setActive(index)}
      onClick={() => props.onSelect(item)}
    >
      {item.icon && <Icon name={item.icon} size={20} />}
      <span class="palette-option-text">
        <span class="palette-option-title">{item.label}</span>
        {item.snippet && (
          <span class="palette-snippet">
            <Highlight text={item.snippet} query={query} />
          </span>
        )}
      </span>
      {index === activeIndex && <Kbd>Enter</Kbd>}
    </div>
  );
  const pageOptions = visible.map((item, index) => !item.command && renderOption(item, index));
  const commandOptions = visible.map((item, index) => item.command && renderOption(item, index));

  return (
    <dialog
      ref={dialogRef}
      class="palette"
      aria-label="コマンドパレット"
      onCancel={(event: Event) => {
        event.preventDefault();
        props.onClose();
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Escape" || event.isComposing) return;
        event.preventDefault();
        props.onClose();
      }}
      onClick={(event: MouseEvent) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div class="palette-input-row">
        <Icon name="search" size={22} />
        <input
          ref={inputRef}
          class="palette-input"
          role="combobox"
          aria-label="ページを検索"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={`${baseId}-list`}
          aria-activedescendant={activeOptionId}
          placeholder={props.placeholder ?? "ページを検索…"}
          value={query}
          onInput={(event: Event) => {
            const value = (event.target as HTMLInputElement).value;
            setQuery(value);
            setActive(0);
            props.onQueryChange?.(value);
          }}
          onKeyDown={onKeyDown}
        />
        {props.noteTitle && (
          <span class="palette-note" title={props.noteTitle}>
            <Chip label={props.noteTitle} />
          </span>
        )}
        <Kbd>Esc</Kbd>
      </div>
      <div class={`palette-content${props.showPreview ? "palette-content-with-preview" : ""}`}>
        <div class="palette-results">
          {props.message && (
            <p class="palette-message" role="status">
              {props.message}
            </p>
          )}
          <div id={`${baseId}-list`} role="listbox" class="palette-list" aria-label="検索結果">
            {pageOptions}
            {commandOptions.some(Boolean) && (
              <div role="group" aria-labelledby={`${baseId}-commands`}>
                <div class="palette-group-label" id={`${baseId}-commands`}>
                  コマンド
                </div>
                {commandOptions}
              </div>
            )}
          </div>
        </div>
        {props.showPreview && (
          <div class="palette-preview">
            {preview && (
              <>
                <h2>{preview.label}</h2>
                {preview.snippet && (
                  <p>
                    <Highlight text={preview.snippet} query={query} />
                  </p>
                )}
                <Button size="sm" variant="primary" onClick={() => props.onSelect(preview)}>
                  開く
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      <footer class="palette-footer">
        <span>
          <Kbd>↑↓</Kbd> 選ぶ
        </span>
        <span>
          <Kbd>Enter</Kbd> 開く
        </span>
        {props.offline && (
          <span class="palette-offline">オフライン · 読み込み済みページを検索</span>
        )}
      </footer>
    </dialog>
  );
}
