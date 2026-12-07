import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useId, useRef, useState } from "hono/jsx/dom";
import { noteInitial } from "../lib/notePresentation";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import "./NoteDialog.css";

export const NOTE_TITLE_MAX = 80;

const colorOptions = [
  { value: 1, label: "青緑" },
  { value: 2, label: "オレンジ" },
  { value: 3, label: "青" },
  { value: 4, label: "紫" },
] as const;

const wording = {
  create: {
    title: "新しいノート",
    description: "ページをまとめる入れ物です。名前はあとから変えられます",
    submit: "作成して開く",
    failure: "ノートを作成できませんでした。時間をおいて再度お試しください。",
  },
  edit: {
    title: "ノートの名前と色",
    description: "移動メニューや一覧の表示が変わります",
    submit: "保存",
    failure: "ノートを保存できませんでした。時間をおいて再度お試しください。",
  },
} as const;

interface NoteDialogProps {
  mode: "create" | "edit";
  initial?: { title: string; color: number | null };
  /** 色を選んでいないときのプレビューの色。 */
  autoColor?: string;
  onClose: () => void;
  onSubmit: (title: string, color: number | null) => Promise<void>;
}

export function NoteDialog({
  mode,
  initial,
  autoColor = "var(--ink-3)",
  onClose,
  onSubmit,
}: NoteDialogProps): JSX.Element {
  const id = useId();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [color, setColor] = useState<number | null>(initial?.color ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const busyRef = useRef(false);
  const text = wording[mode];
  const trimmed = title.trim();
  const length = [...trimmed].length;
  const valid = length >= 1 && length <= NOTE_TITLE_MAX;

  const submit = async () => {
    if (!valid || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await onSubmit(trimmed, color);
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const close = () => {
    if (!busyRef.current) onClose();
  };

  return (
    <Dialog
      open
      title={text.title}
      description={text.description}
      onClose={close}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            キャンセル
          </Button>
          <Button variant="primary" disabled={!valid || busy} onClick={() => void submit()}>
            {text.submit}
          </Button>
        </>
      }
    >
      <form
        class="note-dialog-body"
        onSubmit={(event: Event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <label class="note-dialog-label" for={`${id}-title`}>
            ノート名
          </label>
          <input
            id={`${id}-title`}
            class="z-text-field-input note-dialog-input"
            value={title}
            autofocus
            autocomplete="off"
            aria-invalid={length > NOTE_TITLE_MAX ? "true" : undefined}
            onInput={(event: Event) => setTitle((event.currentTarget as HTMLInputElement).value)}
          />
          <div class="note-dialog-help">
            <span>空欄にはできません</span>
            <span data-over={length > NOTE_TITLE_MAX ? "" : undefined}>
              {length} / {NOTE_TITLE_MAX}
            </span>
          </div>
        </div>
        <div>
          <span class="note-dialog-label" id={`${id}-color`}>
            色
          </span>
          <div class="note-dialog-colors" role="radiogroup" aria-labelledby={`${id}-color`}>
            {colorOptions.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-label={label}
                aria-checked={color === value ? "true" : "false"}
                style={{ backgroundColor: `var(--person-${value})` }}
                onClick={() => setColor(color === value ? null : value)}
              >
                {color === value && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
          <div class="note-dialog-help">
            <span>選ばなければ自動で決まります</span>
          </div>
        </div>
        <div class="note-dialog-preview">
          <span
            class="note-swatch"
            style={{ backgroundColor: color === null ? autoColor : `var(--person-${color})` }}
          >
            {noteInitial(trimmed)}
          </span>
          <div>
            <strong>{trimmed || "ノート名"}</strong>
            <span>移動メニューにはこう表示されます</span>
          </div>
        </div>
        {mode === "create" && (
          <p class="note-dialog-band">
            <Icon name="lock" />
            <span>
              <b>非公開</b>
              で作成します。メンバーの招待や公開範囲は、作成後に「共有」から設定できます。
            </span>
          </p>
        )}
        {failed && (
          <p class="warn-band" role="alert">
            {text.failure}
          </p>
        )}
      </form>
    </Dialog>
  );
}
