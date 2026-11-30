import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useCallback, useEffect, useId, useRef, useState } from "hono/jsx/dom";
import type { MemberListResponse, NoteVisibility } from "../../shared/types";
import {
  ApiError,
  fetchMembers,
  inviteMember,
  removeMember,
  setNoteVisibility,
  updateMember,
  type NoteDetail,
} from "../api";
import { colorToken } from "../lib/notePresentation";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { TextField } from "../ui/TextField";
import "./ShareDialog.css";

const visibilityOptions = [
  {
    value: "private",
    label: "非公開",
    icon: "lock",
    description: "あなたとメンバーだけが読めます",
  },
  {
    value: "unlisted",
    label: "限定公開",
    icon: "link",
    description: "URL を知っている人も読めます",
  },
  {
    value: "public",
    label: "公開",
    icon: "globe",
    description: "Zedi にサインインした全員が読めます",
  },
] as const;

type MemberRole = "editor" | "viewer";

function RoleSelect({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: MemberRole;
  disabled: boolean;
  onChange: (value: MemberRole) => void;
}) {
  return (
    <select
      class="share-role"
      aria-label={label}
      value={value}
      disabled={disabled}
      onInput={(event) => {
        const select = event.currentTarget as HTMLSelectElement;
        const selected = select.value;
        select.value = value;
        if (selected === "editor" || selected === "viewer") onChange(selected);
      }}
    >
      <option value="editor">編集者</option>
      <option value="viewer">閲覧者</option>
    </select>
  );
}

/** Manages a note's share settings and membership. / ノートの公開範囲とメンバーを管理する。 */
export function ShareDialog({
  note,
  homeHref,
  onClose,
  onVisibilityChange,
}: {
  note: NoteDetail;
  homeHref: string;
  onClose: () => void;
  onVisibilityChange: (visibility: NoteVisibility) => void;
}): JSX.Element {
  const id = useId();
  const [visibility, setVisibility] = useState(note.visibility);
  const [members, setMembers] = useState<MemberListResponse["items"]>();
  const [membersError, setMembersError] = useState(false);
  const memberReadSequenceRef = useRef(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writeInProgressRef = useRef(false);
  const emailField = useRef<HTMLInputElement>(null);
  const [inviteRole, setInviteRole] = useState<MemberRole>("viewer");
  const [removeId, setRemoveId] = useState<string>();
  const [copied, setCopied] = useState(false);
  const urlField = useRef<HTMLInputElement>(null);
  const shareUrl = new URL(homeHref, location.origin).href;

  const noteId = note.id;
  const loadMembers = useCallback(async () => {
    const read = ++memberReadSequenceRef.current;
    setMembersError(false);
    try {
      const { items } = await fetchMembers(noteId);
      if (read === memberReadSequenceRef.current) setMembers(items);
    } catch {
      if (read === memberReadSequenceRef.current) setMembersError(true);
    }
  }, [noteId]);
  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const save = async (operation: () => Promise<void>, message: string, invitation = false) => {
    if (writeInProgressRef.current) return;
    writeInProgressRef.current = true;
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (failure) {
      setError(
        invitation && failure instanceof ApiError && failure.status === 404
          ? "このアドレスの Zedi アカウントが見つかりません"
          : message,
      );
    } finally {
      writeInProgressRef.current = false;
      setBusy(false);
    }
  };
  const changeVisibility = (next: NoteVisibility) =>
    save(async () => {
      const previous = visibility;
      setVisibility(next);
      setCopied(false);
      try {
        await setNoteVisibility(note.id, next);
      } catch (failure) {
        setVisibility(previous);
        throw failure;
      }
      onVisibilityChange(next);
    }, "公開範囲を保存できませんでした。");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      urlField.current?.focus();
      urlField.current?.select();
    }
  };
  const close = () => {
    if (!writeInProgressRef.current) onClose();
  };
  const memberCount = members?.filter(({ role }) => role !== "owner").length;

  return (
    <Dialog
      open
      title={`「${note.title}」を共有`}
      description="ノートの中のページすべてに同じ設定がかかります"
      onClose={close}
      footer={
        <>
          <span class="share-footer-note">
            変更はすぐに保存されます。開いている人には 30 秒以内に届きます。
          </span>
          <Button variant="primary" disabled={busy} onClick={close}>
            完了
          </Button>
        </>
      }
    >
      <div class="share-settings">
        <fieldset class="share-visibility" disabled={busy}>
          <legend>誰が読めるか</legend>
          <div class="share-options" role="radiogroup" aria-label="誰が読めるか">
            {visibilityOptions.map(({ value, label, icon, description }) => (
              <label class="share-option" key={value}>
                <input
                  class="z-visually-hidden"
                  type="radio"
                  name={`${id}-visibility`}
                  aria-label={label}
                  aria-describedby={`${id}-${value}`}
                  checked={visibility === value}
                  onChange={() => void changeVisibility(value)}
                />
                <span class="share-option-icon">
                  <Icon name={icon} />
                </span>
                {visibility === value && (
                  <span class="share-visibility-check" aria-hidden="true">
                    <Icon name="check" size={12} />
                  </span>
                )}
                <strong>{label}</strong>
                <span class="share-option-description" id={`${id}-${value}`}>
                  {description}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div class="share-reach">
          <Chip label="あなた" tone="filled" />
          <Chip label="メンバー" count={memberCount} tone="filled" />
          <Chip
            label="URL を知っている人"
            tone={visibility === "private" ? "excluded" : "filled"}
          />
          <Chip label="Zedi の全員" tone={visibility === "public" ? "filled" : "excluded"} />
        </div>
        {visibility !== "private" && (
          <div class="share-link">
            <TextField
              id={`${id}-url`}
              label="共有リンク"
              hideLabel
              readOnly
              value={shareUrl}
              ref={urlField}
            />
            <Button icon={copied ? "check" : "copy"} onClick={() => void copy()}>
              {copied ? "コピーしました" : "リンクをコピー"}
            </Button>
          </div>
        )}
        <p class="share-notice">
          <Icon name="shield" />
          どの範囲でも、読むにはサインインと 2
          段階目の確認が必要です。メンバー以外の人は閲覧だけできます。
        </p>
        {error && (
          <p class="warn-band" role="alert">
            {error}
          </p>
        )}
        <section class="share-members" aria-labelledby={`${id}-members`}>
          <h3 id={`${id}-members`}>メンバー</h3>
          <form
            class="share-invite"
            aria-label="メンバーの招待"
            onSubmit={(event) => {
              event.preventDefault();
              const email = emailField.current?.value.trim();
              if (!email) return;
              void save(
                async () => {
                  await inviteMember(note.id, email, inviteRole);
                  if (emailField.current) emailField.current.value = "";
                  await loadMembers();
                },
                "招待できませんでした。",
                true,
              );
            }}
          >
            <TextField
              id={`${id}-email`}
              label="メールアドレス"
              hideLabel
              type="email"
              required
              placeholder="メールアドレス"
              ref={emailField}
              disabled={busy}
            />
            <RoleSelect
              label="招待する人の権限"
              value={inviteRole}
              disabled={busy}
              onChange={setInviteRole}
            />
            <Button type="submit" disabled={busy}>
              招待
            </Button>
          </form>
          {membersError && (
            <p role="alert">
              メンバーを読み込めませんでした。{" "}
              <Button size="sm" onClick={() => void loadMembers()}>
                再読み込み
              </Button>
            </p>
          )}
          {members && (
            <ul class="share-member-list">
              {members.map((member) => (
                <li key={member.userId} class="share-member">
                  <Avatar name={member.name} color={colorToken(member.userId)} />
                  <div class="share-member-details">
                    <strong>{member.name}</strong>
                    <span>{member.email}</span>
                  </div>
                  {member.role === "owner" ? (
                    <span>オーナー</span>
                  ) : (
                    <div class="share-member-actions">
                      <RoleSelect
                        label={`${member.name}の権限`}
                        value={member.role}
                        disabled={busy}
                        onChange={(role) =>
                          void save(async () => {
                            await updateMember(note.id, member.userId, role);
                            memberReadSequenceRef.current++;
                            setMembers((items) =>
                              items?.map((item) =>
                                item.userId === member.userId ? { ...item, role } : item,
                              ),
                            );
                          }, "メンバーの権限を保存できませんでした。")
                        }
                      />
                      {removeId === member.userId ? (
                        <>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void save(async () => {
                                await removeMember(note.id, member.userId);
                                memberReadSequenceRef.current++;
                                setMembers((items) =>
                                  items?.filter((item) => item.userId !== member.userId),
                                );
                                setRemoveId(undefined);
                              }, "メンバーを外せませんでした。")
                            }
                          >
                            外す
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => setRemoveId(undefined)}
                          >
                            やめる
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => setRemoveId(member.userId)}
                        >
                          外す
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
}
