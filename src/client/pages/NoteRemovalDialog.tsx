import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useId, useRef, useState } from "hono/jsx/dom";
import type { NoteVisibility } from "../../shared/types";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import "./NoteDialog.css";

interface NoteRemovalDialogProps {
  kind: "delete" | "leave";
  note: { title: string; pageCount: number; visibility: NoteVisibility };
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function NoteRemovalDialog({
  kind,
  note,
  onClose,
  onConfirm,
}: NoteRemovalDialogProps): JSX.Element {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const busyRef = useRef(false);
  const deleting = kind === "delete";
  const ready = !deleting || typed === note.title;

  const confirm = async () => {
    if (!ready || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await onConfirm();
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
      title={deleting ? `「${note.title}」を削除しますか？` : `「${note.title}」から抜けますか？`}
      description={
        deleting
          ? `ノートの中の ${note.pageCount.toLocaleString()} ページも一緒に削除されます`
          : note.visibility === "private"
            ? "抜けると、このノートを開けなくなります。再び参加するには、オーナーからの招待が必要です"
            : "抜けてもこのノートは閲覧できます。編集や共有メンバーとしての参加はできなくなります"
      }
      onClose={close}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            キャンセル
          </Button>
          <Button variant="danger" disabled={!ready || busy} onClick={() => void confirm()}>
            {deleting ? "削除する" : "抜ける"}
          </Button>
        </>
      }
    >
      <form
        class="note-dialog-body"
        onSubmit={(event: Event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        {deleting && (
          <>
            <p class="note-dialog-band" data-tone="danger">
              <Icon name="info" />
              <span>この操作は取り消せません。メンバーもこのノートを開けなくなります。</span>
            </p>
            <div>
              <label class="note-dialog-label" for={`${id}-name`}>
                確認のため、ノート名を入力してください
              </label>
              <input
                id={`${id}-name`}
                class="z-text-field-input note-dialog-input"
                value={typed}
                autocomplete="off"
                onInput={(event: Event) =>
                  setTyped((event.currentTarget as HTMLInputElement).value)
                }
              />
            </div>
          </>
        )}
        {failed && (
          <p class="warn-band" role="alert">
            {deleting
              ? "ノートを削除できませんでした。時間をおいて再度お試しください。"
              : "ノートから抜けられませんでした。時間をおいて再度お試しください。"}
          </p>
        )}
      </form>
    </Dialog>
  );
}
