import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useContext, useState } from "hono/jsx/dom";
import type { NoteListResponse, NoteSummary, NoteVisibility } from "../../shared/types";
import { deleteNote, fetchNotes, removeMember, updateNote } from "../api";
import { colorToken, noteColorToken, noteHome, noteInitial } from "../lib/notePresentation";
import { QueryClientContext, useQuery } from "../lib/query";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { usePopover } from "../ui/usePopover";
import { NoteDialog } from "./NoteDialog";
import { NoteRemovalDialog } from "./NoteRemovalDialog";
import "./NoteDialog.css";
import "./NotesIndexPage.css";

const visibilityLabels: Record<NoteVisibility, string> = {
  private: "非公開",
  unlisted: "限定公開",
  public: "公開",
};
const roleLabels = { owner: "オーナー", editor: "編集者", viewer: "閲覧者" } as const;

type Action = "rename" | "delete" | "leave";

interface NotesIndexPageProps {
  userId: string;
  currentNoteId: string;
  onCreate: () => void;
  onShare: (noteId: string) => void;
  /** 削除したか抜けたあとに呼ぶ。 */
  onRemoved: (noteId: string) => void;
}

function MenuItem({
  icon,
  label,
  danger,
  disabled,
  hint,
  onSelect,
}: {
  icon: IconName;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
  onSelect: () => void;
}) {
  return (
    <>
      <button
        type="button"
        role="menuitem"
        data-danger={danger ? "" : undefined}
        aria-disabled={disabled ? "true" : undefined}
        onClick={disabled ? undefined : onSelect}
      >
        <Icon name={icon} />
        {label}
      </button>
      {disabled && hint && <p class="note-menu-hint">{hint}</p>}
    </>
  );
}

function NoteMenu({
  note,
  onAction,
  onShare,
}: {
  note: NoteSummary;
  onAction: (action: Action) => void;
  onShare: () => void;
}) {
  const { open, close, toggle, rootRef } = usePopover();
  const choose = (run: () => void) => () => {
    close();
    run();
  };
  return (
    <div class="note-menu-root" ref={rootRef}>
      <button
        type="button"
        class="z-icon-button z-icon-button-ghost"
        aria-label={`${note.title}の操作`}
        aria-haspopup="menu"
        aria-expanded={open ? "true" : "false"}
        onClick={toggle}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div class="note-menu" role="menu" aria-label={`${note.title}の操作`}>
          {note.role === "owner" ? (
            <>
              <MenuItem
                icon="edit"
                label="名前と色を変更"
                onSelect={choose(() => onAction("rename"))}
              />
              <MenuItem icon="share" label="共有" onSelect={choose(onShare)} />
              <hr />
              <MenuItem
                icon="trash"
                label="ノートを削除…"
                danger
                disabled={note.isDefault}
                hint="既定のノートは削除できません"
                onSelect={choose(() => onAction("delete"))}
              />
            </>
          ) : (
            <MenuItem
              icon="back"
              label="ノートから抜ける"
              danger
              onSelect={choose(() => onAction("leave"))}
            />
          )}
        </div>
      )}
    </div>
  );
}

function NoteCard({
  note,
  current,
  onAction,
  onShare,
}: {
  note: NoteSummary;
  current: boolean;
  onAction: (action: Action) => void;
  onShare: () => void;
}) {
  const owned = note.role === "owner";
  return (
    <li class="note-item">
      <a
        class="note-card"
        href={owned && note.isDefault ? "/notes" : noteHome(note.id)}
        aria-current={current ? "page" : undefined}
      >
        <span class="note-swatch" style={{ backgroundColor: noteColorToken(note) }}>
          {noteInitial(note.title)}
        </span>
        <span class="note-card-text">
          <strong>{note.title}</strong>
          <small>
            {owned ? (
              <>
                <span>{note.pageCount.toLocaleString()} ページ</span>
                <span>{visibilityLabels[note.visibility]}</span>
              </>
            ) : (
              <>
                <Avatar name={note.ownerName} size={16} color={colorToken(note.ownerName)} />
                <span>{note.ownerName}</span>
                <span class="pill">{roleLabels[note.role]}</span>
              </>
            )}
            {current && <span class="pill current">表示中</span>}
          </small>
        </span>
      </a>
      <NoteMenu note={note} onAction={onAction} onShare={onShare} />
    </li>
  );
}

export function NotesIndexPage({
  userId,
  currentNoteId,
  onCreate,
  onShare,
  onRemoved,
}: NotesIndexPageProps): JSX.Element {
  const client = useContext(QueryClientContext);
  const notes = useQuery({ queryKey: ["notes"], queryFn: fetchNotes });
  const [dialog, setDialog] = useState<{ action: Action; note: NoteSummary }>();
  const items = notes.data?.items ?? [];
  const own = items.filter(({ role }) => role === "owner");
  const shared = items.filter(({ role }) => role !== "owner");
  const reload = () => void client?.invalidateQueries({ queryKey: ["notes"], exact: true });
  const finish = (noteId: string) => {
    client?.removeQueries({ queryKey: ["note", noteId] });
    // 再読み込みが失敗しても、消したカードが残らないようにする
    client?.setQueryData<NoteListResponse>(
      ["notes"],
      (old) => old && { ...old, items: old.items.filter(({ id }) => id !== noteId) },
    );
    reload();
    setDialog(undefined);
    onRemoved(noteId);
  };
  const close = () => setDialog(undefined);

  const renderCards = (list: NoteSummary[], label: string, withNew: boolean) => (
    <ul class="note-grid" role="list" aria-label={label}>
      {list.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          current={note.id === currentNoteId}
          onAction={(action) => setDialog({ action, note })}
          onShare={() => onShare(note.id)}
        />
      ))}
      {withNew && (
        <li class="note-item">
          <button type="button" class="note-card note-card-new" onClick={onCreate}>
            <span class="note-swatch">
              <Icon name="plus" />
            </span>
            <span class="note-card-text">
              <strong>新しいノート</strong>
              <small>名前を付けて作成</small>
            </span>
          </button>
        </li>
      )}
    </ul>
  );

  return (
    <section class="notes-index">
      <header class="notes-index-header">
        <div>
          <h1>ノート</h1>
          {notes.data && (
            <p>
              自分のノート {own.length} ・ 共有されたノート {shared.length}
            </p>
          )}
        </div>
        <Button variant="primary" icon="plus" onClick={onCreate}>
          新しいノート
        </Button>
      </header>
      {notes.isPending && <p class="muted">読み込み中…</p>}
      {notes.isError && !notes.data && (
        <div class="notes-home-feedback" role="alert">
          <p>ノートを読み込めませんでした。</p>
          <Button onClick={() => void notes.refetch()}>再読み込み</Button>
        </div>
      )}
      {notes.data && (
        <>
          <h2>自分のノート</h2>
          {renderCards(own, "自分のノート", true)}
          {shared.length > 0 && (
            <>
              <h2>共有されたノート</h2>
              {renderCards(shared, "共有されたノート", false)}
            </>
          )}
        </>
      )}
      {dialog?.action === "rename" && (
        <NoteDialog
          mode="edit"
          initial={{ title: dialog.note.title, color: dialog.note.color }}
          autoColor={colorToken(dialog.note.id)}
          onClose={close}
          onSubmit={async (title, color) => {
            await updateNote(dialog.note.id, { title, color });
            void client?.invalidateQueries({ queryKey: ["note", dialog.note.id] });
            reload();
            close();
          }}
        />
      )}
      {dialog?.action === "delete" && (
        <NoteRemovalDialog
          kind="delete"
          note={dialog.note}
          onClose={close}
          onConfirm={async () => {
            await deleteNote(dialog.note.id);
            finish(dialog.note.id);
          }}
        />
      )}
      {dialog?.action === "leave" && (
        <NoteRemovalDialog
          kind="leave"
          note={dialog.note}
          onClose={close}
          onConfirm={async () => {
            await removeMember(dialog.note.id, userId);
            finish(dialog.note.id);
          }}
        />
      )}
    </section>
  );
}
