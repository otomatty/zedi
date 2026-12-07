import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useState } from "hono/jsx/dom";
import { Icon } from "../ui/Icon";
import { usePopover } from "../ui/usePopover";

interface ImageToolbarProps {
  alt: string;
  onSaveAlt: (alt: string) => void;
  onReplace: () => void;
  onDelete: () => void;
}

export function ImageToolbar({
  alt,
  onSaveAlt,
  onReplace,
  onDelete,
}: ImageToolbarProps): JSX.Element {
  const popover = usePopover();
  const [draft, setDraft] = useState(alt);

  // 描画を待たず、入力欄の今の値を読む(入力直後の Enter でも取りこぼさない)。
  const commit = (field: HTMLInputElement) => {
    const next = field.value.trim();
    if (next !== alt) onSaveAlt(next);
  };

  return (
    <div class="image-toolbar-anchor" ref={popover.rootRef}>
      <div class="image-toolbar" role="toolbar" aria-label="画像">
        <button
          type="button"
          aria-label="代替テキスト"
          aria-expanded={popover.open ? "true" : "false"}
          onClick={() => {
            if (!popover.open) setDraft(alt);
            popover.toggle();
          }}
        >
          <Icon name="altText" />
          <span class="lbl">代替テキスト</span>
        </button>
        <button type="button" aria-label="置き換え" onClick={onReplace}>
          <Icon name="swap" />
          <span class="lbl">置き換え</span>
        </button>
        <span class="sep" />
        <button type="button" class="danger" aria-label="削除" onClick={onDelete}>
          <Icon name="trash" />
        </button>
      </div>
      {popover.open && (
        <div class="alt-pop">
          <label class="field-label" for="image-alt-input">
            代替テキスト
          </label>
          <input
            id="image-alt-input"
            class="z-text-field-input"
            value={draft}
            autofocus
            autocomplete="off"
            onInput={(event: Event) => setDraft((event.currentTarget as HTMLInputElement).value)}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              commit(event.currentTarget as HTMLInputElement);
              popover.close();
            }}
            onBlur={(event: FocusEvent) => commit(event.currentTarget as HTMLInputElement)}
          />
          <div class="field-help">画像が表示できないときや、読み上げで使われます</div>
        </div>
      )}
    </div>
  );
}
