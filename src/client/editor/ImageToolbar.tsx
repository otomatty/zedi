import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useRef, useState } from "hono/jsx/dom";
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
  // 開いたときの値。手を入れていない欄は、共同編集で変わった alt を上書きしない。
  const openedRef = useRef(alt);

  // 描画を待たず、入力欄の今の値を読む(入力直後の Enter でも取りこぼさない)。
  const commit = (field: HTMLInputElement) => {
    const next = field.value.trim();
    if (next === openedRef.current.trim()) return;
    // 今の値と同じなら保存は要らない。基準だけ進め、後の共同編集を上書きしないようにする。
    if (next !== alt) onSaveAlt(next);
    // 保存した値を基準にする。欄を開いたまま元の値へ戻した編集も保存できるように。
    openedRef.current = next;
  };

  return (
    <div class="image-toolbar-anchor" ref={popover.rootRef}>
      <div class="image-toolbar" role="toolbar" aria-label="画像">
        <button
          type="button"
          aria-label="代替テキスト"
          aria-expanded={popover.open ? "true" : "false"}
          onClick={() => {
            if (!popover.open) {
              openedRef.current = alt;
              setDraft(alt);
            }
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
              // 日本語変換の確定の Enter では保存も閉じるのもしない。
              if (event.key !== "Enter" || event.isComposing) return;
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
