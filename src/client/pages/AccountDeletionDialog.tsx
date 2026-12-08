import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useEffect, useId, useRef, useState } from "hono/jsx/dom";
import {
  AccountDeletionError,
  accountApi,
  type AccountApi,
  type DeletionSummary,
} from "../accountApi";
import { noteColorToken } from "../lib/notePresentation";
import { messageFor, prompt } from "../lib/secondFactorErrors";
import { browserWebAuthn, type WebAuthnClient } from "../lib/webauthn";
import {
  secondFactorApi,
  type SecondFactorApi,
  type SecondFactorMethods,
} from "../secondFactorApi";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { VerifyView, type VerifyMethod } from "./SecondFactorViews";
import "./NoteDialog.css";
import "./AccountDeletionDialog.css";

type Phase =
  | { kind: "loading" }
  | { kind: "loadFailed" }
  | { kind: "confirm"; summary: DeletionSummary }
  | { kind: "reverify"; summary: DeletionSummary; methods: SecondFactorMethods };

const sameEmail = (typed: string, email: string) =>
  typed.trim().toLowerCase() === email.trim().toLowerCase();

function Summary({ summary }: { summary: DeletionSummary }) {
  const { owned, shared, memberOf } = summary;
  return (
    <div class="del-summary">
      {owned.notes > 0 && (
        <div class="del-row">
          <Icon name="page" />
          <div>
            <b>
              あなたが持ち主のノート {owned.notes.toLocaleString()} 件(
              {owned.pages.toLocaleString()} ページ)
            </b>
            <span>中身と画像も削除します</span>
          </div>
        </div>
      )}
      {shared.length > 0 && (
        <div class="del-row warn">
          <Icon name="share" />
          <div>
            <b>そのうち共有中のノート {shared.length.toLocaleString()} 件</b>
            <span>メンバーも開けなくなります</span>
            <ul class="del-notes" aria-label="共有中のノート">
              {shared.map((note) => (
                <li>
                  <span class="dot" style={{ background: noteColorToken(note) }} />
                  {note.title}
                  <em>
                    <Icon name={note.members > 0 ? "face" : "link"} size={14} />
                    {[
                      note.members > 0 ? `メンバー ${note.members.toLocaleString()} 人` : null,
                      note.link ? "リンクで公開" : null,
                    ]
                      .filter(Boolean)
                      .join("・")}
                  </em>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {memberOf > 0 && (
        <div class="del-row keep">
          <Icon name="check" />
          <div>
            <b>ほかの人のノート {memberOf.toLocaleString()} 件</b>
            <span>メンバーから外れます。あなたが上げた画像は、そのノートに残ります</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Reverify({
  methods,
  webauthn,
  api,
  onVerified,
}: {
  methods: SecondFactorMethods;
  webauthn: WebAuthnClient;
  api: SecondFactorApi;
  onVerified: () => void;
}) {
  const available: Record<VerifyMethod, boolean> = {
    passkey: methods.passkeys.length > 0 && webauthn.supported(),
    totp: methods.totp,
    recovery: methods.recoveryCodesRemaining > 0,
  };
  const first: VerifyMethod = available.passkey ? "passkey" : available.totp ? "totp" : "recovery";
  const [method, setMethod] = useState<VerifyMethod>(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = available[method] ? method : first;

  const run = (step: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    step().then(onVerified, (e: unknown) => {
      setError(messageFor(e));
      setBusy(false);
    });
  };

  return (
    <div class="note-dialog-body">
      <p class="note-dialog-band">
        <Icon name="info" />
        <span>
          前回の確認から 5 分を過ぎました。削除の前に、2 段階目の確認をもう一度してください。
        </span>
      </p>
      <VerifyView
        method={shown}
        available={available}
        busy={busy}
        onPasskey={() =>
          run(async () => {
            const { options } = await api.startPasskeyAuthentication();
            await api.verifyPasskey(await prompt(() => webauthn.authenticate(options)));
          })
        }
        onCode={(code) =>
          run(async () => {
            if (shown === "totp") await api.verifyTotp(code);
            else await api.verifyRecoveryCode(code);
          })
        }
        onSwitch={setMethod}
      />
      {error && (
        <p class="warn-band" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function AccountDeletionDialog({
  api = accountApi,
  secondFactor = secondFactorApi,
  webauthn = browserWebAuthn,
  onClose,
  onDeleted,
}: {
  api?: AccountApi;
  secondFactor?: SecondFactorApi;
  webauthn?: WebAuthnClient;
  onClose: () => void;
  onDeleted: () => void;
}): JSX.Element {
  const id = useId();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    setPhase({ kind: "loading" });
    Promise.all([api.deletionSummary(), secondFactor.methods().catch(() => null)]).then(
      ([summary, methods]) => {
        if (!active) return;
        setPhase(
          methods && !methods.recentlyVerified
            ? { kind: "reverify", summary, methods }
            : { kind: "confirm", summary },
        );
      },
      () => active && setPhase({ kind: "loadFailed" }),
    );
    return () => {
      active = false;
    };
  }, [attempt, api, secondFactor]);

  const close = () => {
    if (!busyRef.current) onClose();
  };

  const toReverify = async (summary: DeletionSummary) => {
    try {
      setPhase({ kind: "reverify", summary, methods: await secondFactor.methods() });
    } catch {
      setFailed(true);
    }
  };

  const confirm = async (summary: DeletionSummary) => {
    if (!sameEmail(typed, summary.email) || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await api.deleteAccount(typed);
      onDeleted();
      return;
    } catch (error) {
      if (error instanceof AccountDeletionError && error.reason === "reverification_required") {
        await toReverify(summary);
      } else {
        setFailed(true);
      }
    }
    busyRef.current = false;
    setBusy(false);
  };

  if (phase.kind === "reverify") {
    return (
      <Dialog
        open
        title="まず本人の確認をします"
        description="アカウントの削除は、確認から 5 分以内だけできます"
        onClose={close}
      >
        <Reverify
          methods={phase.methods}
          webauthn={webauthn}
          api={secondFactor}
          onVerified={() => setPhase({ kind: "confirm", summary: phase.summary })}
        />
      </Dialog>
    );
  }

  const summary = phase.kind === "confirm" ? phase.summary : null;
  const ready = summary !== null && sameEmail(typed, summary.email);
  return (
    <Dialog
      open
      title="アカウントを削除しますか？"
      description="この操作は取り消せません。削除するとサインアウトします"
      onClose={close}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            キャンセル
          </Button>
          <Button
            variant="danger"
            disabled={!ready || busy}
            onClick={() => summary && void confirm(summary)}
          >
            {busy ? "削除しています…" : "アカウントを削除する"}
          </Button>
        </>
      }
    >
      {phase.kind === "loading" && <p class="muted">読み込み中…</p>}
      {phase.kind === "loadFailed" && (
        <p role="alert">
          削除の内容を読み込めませんでした。{" "}
          <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
            再読み込み
          </Button>
        </p>
      )}
      {summary && (
        <form
          class="note-dialog-body"
          onSubmit={(event: Event) => {
            event.preventDefault();
            void confirm(summary);
          }}
        >
          <Summary summary={summary} />
          <div>
            <label class="note-dialog-label" for={`${id}-email`}>
              確認のため、メールアドレス <b>{summary.email}</b> を入力してください
            </label>
            <input
              id={`${id}-email`}
              class="z-text-field-input note-dialog-input"
              autocomplete="off"
              value={typed}
              data-ok={ready ? "" : undefined}
              onInput={(event: Event) => setTyped((event.currentTarget as HTMLInputElement).value)}
            />
          </div>
          {failed && (
            <p class="warn-band" role="alert">
              アカウントを削除できませんでした。時間をおいて再度お試しください。
            </p>
          )}
        </form>
      )}
    </Dialog>
  );
}
