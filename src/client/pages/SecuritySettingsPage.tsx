import type { HtmlEscapedString } from "hono/utils/html";
import { useEffect, useRef, useState } from "hono/jsx/dom";
import { hasLowRecoveryCodes } from "../lib/lowRecoveryCodes";
import { PasskeyPromptError, messageFor, prompt, refusedAs } from "../lib/secondFactorErrors";
import {
  browserWebAuthn,
  type PublicKeyCredentialCreationOptionsJSON,
  type WebAuthnClient,
} from "../lib/webauthn";
import {
  secondFactorApi,
  type PasskeySummary,
  type SecondFactorApi,
  type SecondFactorMethods,
} from "../secondFactorApi";
import { accountApi, type AccountApi } from "../accountApi";
import { markAccountDeleted } from "../lib/accountDeleted";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { RecoveryCodesActions } from "../ui/RecoveryCodesActions";
import { AccountDeletionDialog } from "./AccountDeletionDialog";
import {
  PasskeyEnrollView,
  TotpEnrollView,
  VerifyView,
  type VerifyMethod,
} from "./SecondFactorViews";

type Loaded =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "loaded"; methods: SecondFactorMethods };

type Confirming = { kind: "passkey"; id: string } | { kind: "totp" } | { kind: "others" } | null;

/** ページの上と「ほかの端末」の欄に出す、直前の操作の結果。 */
type Notice = { kind: "removed"; subject: string } | { kind: "othersEnded" } | null;

type Panel =
  | { kind: "enrollPasskey"; options: PublicKeyCredentialCreationOptionsJSON }
  | { kind: "enrollTotp"; secret: string; uri: string }
  | { kind: "codes"; codes: string[]; offer: string; switched: boolean }
  | null;

const retryable = (error: unknown) =>
  refusedAs(error, "invalid_code") || error instanceof PasskeyPromptError;

/** このページに向かないセッションになった拒否。アプリにセッションを確かめ直させる。 */
const sessionEnded = (error: unknown) =>
  refusedAs(error, "unauthorized") || refusedAs(error, "second_factor_required");

const day = (ms: number) => new Date(ms).toLocaleDateString("ja-JP");

/** 新しい番号で一覧を読み、最新の番号の結果だけを反映する。 */
function loadMethods(
  api: SecondFactorApi,
  ticketRef: { current: number },
  setLoaded: (loaded: Loaded) => void,
  onSessionEnded: () => void,
) {
  const ticket = ++ticketRef.current;
  const latest = () => ticketRef.current === ticket;
  api.methods().then(
    (methods) => {
      if (latest()) setLoaded({ status: "loaded", methods });
    },
    (e: unknown) => {
      if (!latest()) return;
      if (sessionEnded(e)) onSessionEnded();
      else setLoaded({ status: "failed" });
    },
  );
}

/**
 * 読み直しは、カウンタを見る effect ではなく必要なイベントから始める: hono/jsx は 1 回の変更で
 * その effect を 2 回実行することがある。
 */
function useMethods(api: SecondFactorApi, onSessionChange: () => void) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const ticketRef = useRef(0);
  const sessionChangedRef = useRef(onSessionChange);
  useEffect(() => {
    sessionChangedRef.current = onSessionChange;
  });

  useEffect(() => {
    loadMethods(api, ticketRef, setLoaded, () => sessionChangedRef.current());
    return () => {
      // Drops the answer of a load still in flight when the page goes away.
      ticketRef.current += 1;
    };
  }, [api]);

  const reload = () => loadMethods(api, ticketRef, setLoaded, () => sessionChangedRef.current());
  return { loaded, reload };
}

/** 変更は 2 段階目の確認から 5 分間だけ許す。 */
function ReverifySection({
  methods,
  passkeySupported,
  busy,
  onPasskey,
  onCode,
}: {
  methods: SecondFactorMethods;
  passkeySupported: boolean;
  busy: boolean;
  onPasskey: () => void;
  onCode: (method: VerifyMethod, code: string) => void;
}) {
  const available: Record<VerifyMethod, boolean> = {
    passkey: methods.passkeys.length > 0 && passkeySupported,
    totp: methods.totp,
    recovery: methods.recoveryCodesRemaining > 0,
  };
  const first: VerifyMethod = available.passkey ? "passkey" : available.totp ? "totp" : "recovery";
  const [method, setMethod] = useState<VerifyMethod>(first);
  const shown = available[method] ? method : first;
  return (
    <section class="reverify">
      <h2>もう一度確認してください</h2>
      <p>確認方法を変えるには、2 段階目の確認がもう一度必要です。確認から 5 分間変更できます。</p>
      <VerifyView
        method={shown}
        available={available}
        busy={busy}
        onPasskey={onPasskey}
        onCode={(code) => onCode(shown, code)}
        onSwitch={setMethod}
      />
    </section>
  );
}

function ConfirmRemoval({
  what,
  busy,
  onConfirm,
  onCancel,
}: {
  what: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div class="confirm" role="group" aria-label={`${what}の削除`}>
      <span>{what}を削除しますか？</span>
      <Button variant="danger" disabled={busy} onClick={onConfirm}>
        削除する
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        やめる
      </Button>
      <small>削除すると、この端末以外はサインアウトします。</small>
    </div>
  );
}

interface Controls {
  canChange: boolean;
  canRemove: boolean;
  busy: boolean;
  confirming: Confirming;
  setConfirming: (confirming: Confirming) => void;
}

function PasskeyItem({
  passkey,
  controls,
  onRemove,
}: {
  passkey: PasskeySummary;
  controls: Controls;
  onRemove: () => void;
}) {
  const { canChange, canRemove, busy, confirming, setConfirming } = controls;
  return (
    <li>
      <span class="method-name">{passkey.name}</span>
      <span class="muted">
        登録: {day(passkey.createdAt)} ・{" "}
        {passkey.lastUsedAt === null
          ? "まだ使っていません"
          : `最後に使った日: ${day(passkey.lastUsedAt)}`}
      </span>
      {confirming?.kind === "passkey" && confirming.id === passkey.id ? (
        <ConfirmRemoval
          what={passkey.name}
          busy={busy}
          onConfirm={onRemove}
          onCancel={() => setConfirming(null)}
        />
      ) : (
        <Button
          disabled={!canChange || !canRemove}
          onClick={() => setConfirming({ kind: "passkey", id: passkey.id })}
        >
          {passkey.name} を削除
        </Button>
      )}
    </li>
  );
}

function PasskeySection({
  passkeys,
  supported,
  controls,
  onRemove,
  onAdd,
}: {
  passkeys: PasskeySummary[];
  supported: boolean;
  controls: Controls;
  onRemove: (passkey: PasskeySummary) => void;
  onAdd: () => void;
}) {
  return (
    <section>
      <h2>パスキー</h2>
      {passkeys.length > 0 ? (
        <ul aria-label="登録したパスキー" class="method-list">
          {passkeys.map((passkey) => (
            <PasskeyItem passkey={passkey} controls={controls} onRemove={() => onRemove(passkey)} />
          ))}
        </ul>
      ) : (
        <p class="muted">パスキーは登録されていません。</p>
      )}
      {supported && (
        <Button disabled={!controls.canChange} onClick={onAdd}>
          パスキーを追加
        </Button>
      )}
    </section>
  );
}

function TotpSection({
  registered,
  controls,
  onRemove,
  onAdd,
}: {
  registered: boolean;
  controls: Controls;
  onRemove: () => void;
  onAdd: () => void;
}) {
  const { canChange, canRemove, busy, confirming, setConfirming } = controls;
  const asked = registered && confirming?.kind === "totp";
  return (
    <section>
      <h2>認証アプリ</h2>
      <p class="security-status" data-registered={String(registered)}>
        認証アプリ: {registered ? "登録済み" : "未登録"}
      </p>
      {asked && (
        <ConfirmRemoval
          what="認証アプリ"
          busy={busy}
          onConfirm={onRemove}
          onCancel={() => setConfirming(null)}
        />
      )}
      {registered && !asked && (
        <Button disabled={!canChange || !canRemove} onClick={() => setConfirming({ kind: "totp" })}>
          認証アプリを削除
        </Button>
      )}
      {!registered && (
        <Button disabled={!canChange} onClick={onAdd}>
          認証アプリを登録
        </Button>
      )}
    </section>
  );
}

/** 確認方法は消さず、ほかの端末のサインインだけを終える。守るための操作なので、直前の 2 段階目は要らない。 */
function OtherSessionsSection({
  asking,
  done,
  busy,
  onAsk,
  onCancel,
  onConfirm,
}: {
  asking: boolean;
  done: boolean;
  busy: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <section class="sessions-zone">
      <h2>ほかの端末</h2>
      <p>
        この端末以外のサインインをすべて終えます。なくした端末や、共用の端末でサインインしたままのときに使います。
      </p>
      {done && (
        <p class="done-band" role="status">
          <Icon name="check" />
          ほかの端末からサインアウトしました。
        </p>
      )}
      {asking ? (
        <div class="confirm" role="group" aria-label="ほかの端末からサインアウト">
          <span>ほかの端末からサインアウトしますか？</span>
          <Button variant="danger" disabled={busy} onClick={onConfirm}>
            サインアウトする
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            やめる
          </Button>
          <small>
            この端末はサインインしたままです。開いている共同編集も、30 秒ごとの確認で切れます。
          </small>
        </div>
      ) : (
        <Button icon="signOut" disabled={busy} onClick={onAsk}>
          ほかの端末からサインアウト
        </Button>
      )}
    </section>
  );
}

function RecoveryCodesSection({
  remaining,
  canChange,
  onRenew,
}: {
  remaining: number;
  canChange: boolean;
  onRenew: () => void;
}) {
  return (
    <section>
      <h2>復旧用コード</h2>
      <p>確認方法をすべて使えなくなったときに使います。残り {remaining} 個</p>
      {hasLowRecoveryCodes(remaining) && (
        <p role="status" class="warn-band" data-testid="recovery-codes-low">
          {remaining === 0
            ? "復旧用コードが残っていません。作り直してください。"
            : "復旧用コードの残りが少なくなっています。作り直してください。"}
        </p>
      )}
      <Button disabled={!canChange} onClick={onRenew}>
        復旧用コードを作り直す
      </Button>
    </section>
  );
}

/** 保存したと確かめてから切り替える。それまでは前のコードが使えるので、画面や通信が失敗しても失われない。 */
function NewCodesView({
  codes,
  switched,
  busy,
  onSwitch,
}: {
  codes: string[];
  switched: boolean;
  busy: boolean;
  onSwitch: () => void;
}) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <h2>新しい復旧用コード</h2>
      <p>
        {switched
          ? "切り替えました。前のコードは使えなくなりました。"
          : "このコードを保存してから切り替えてください。切り替えるまでは前のコードが使えます。このコードは今しか表示されません。"}
      </p>
      <ol aria-label="新しい復旧用コード" class="recovery-codes" data-testid="new-recovery-codes">
        {codes.map((code) => (
          <li>{code}</li>
        ))}
      </ol>
      {!switched && (
        <>
          <RecoveryCodesActions codes={codes} testId="new-recovery-codes" />
          <label class="checkbox">
            <input
              type="checkbox"
              checked={saved}
              onChange={(event: Event) => setSaved((event.target as HTMLInputElement).checked)}
              data-testid="new-recovery-codes-saved"
            />
            新しいコードを保存しました
          </label>
          <Button disabled={busy || !saved} onClick={onSwitch}>
            このコードに切り替える
          </Button>
        </>
      )}
    </>
  );
}

function PanelView({
  panel,
  busy,
  onRegisterPasskey,
  onConfirmTotp,
  onSwitchCodes,
  onClose,
}: {
  panel: Exclude<Panel, null>;
  busy: boolean;
  onRegisterPasskey: (options: PublicKeyCredentialCreationOptionsJSON) => void;
  onConfirmTotp: (code: string) => void;
  onSwitchCodes: (offer: string) => void;
  onClose: () => void;
}) {
  return (
    <section class="panel">
      {panel.kind === "enrollPasskey" && (
        <>
          <h2>パスキーを追加</h2>
          <PasskeyEnrollView busy={busy} onRegister={() => onRegisterPasskey(panel.options)} />
        </>
      )}
      {panel.kind === "enrollTotp" && (
        <>
          <h2>認証アプリを登録</h2>
          <TotpEnrollView
            secret={panel.secret}
            uri={panel.uri}
            busy={busy}
            onSubmit={onConfirmTotp}
          />
        </>
      )}
      {panel.kind === "codes" && (
        <NewCodesView
          codes={panel.codes}
          switched={panel.switched}
          busy={busy}
          onSwitch={() => onSwitchCodes(panel.offer)}
        />
      )}
      <Button variant="ghost" onClick={onClose}>
        {panel.kind === "codes" && panel.switched ? "閉じる" : "やめる"}
      </Button>
    </section>
  );
}

/** 1 つずつ実行し、断られたら一覧を読み直す（変わったのが原因かもしれないため）。 */
function useChanges(
  api: SecondFactorApi,
  webauthn: WebAuthnClient,
  reload: () => void,
  onSessionChange: () => void,
) {
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const run = (step: () => Promise<void>, keepsPanel = retryable) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    step()
      .catch((e: unknown) => {
        if (sessionEnded(e)) return onSessionChange();
        setError(messageFor(e));
        if (!refusedAs(e, "invalid_code")) setConfirming(null);
        if (!keepsPanel(e)) setPanel(null);
        reload();
      })
      .finally(() => setBusy(false));
  };

  const changed = () => {
    setConfirming(null);
    setPanel(null);
    reload();
  };

  const actions = {
    verifyPasskey: () =>
      run(async () => {
        const { options } = await api.startPasskeyAuthentication();
        await api.verifyPasskey(await prompt(() => webauthn.authenticate(options)));
        reload();
      }),
    verifyCode: (method: VerifyMethod, code: string) =>
      run(async () => {
        if (method === "totp") await api.verifyTotp(code);
        else await api.verifyRecoveryCode(code);
        reload();
      }),
    removePasskey: (id: string, name: string) =>
      run(async () => {
        await api.deletePasskey(id);
        changed();
        setNotice({ kind: "removed", subject: `${name} を` });
      }),
    removeTotp: () =>
      run(async () => {
        await api.deleteTotp();
        changed();
        setNotice({ kind: "removed", subject: "認証アプリを" });
      }),
    endOtherSessions: () =>
      run(async () => {
        await api.endOtherSessions();
        setConfirming(null);
        setNotice({ kind: "othersEnded" });
      }),
    startPasskey: () =>
      run(async () => {
        const { options } = await api.startPasskeyRegistration();
        setPanel({ kind: "enrollPasskey", options });
      }),
    registerPasskey: (options: PublicKeyCredentialCreationOptionsJSON) =>
      run(async () => {
        await api.confirmPasskeyRegistration(await prompt(() => webauthn.register(options)));
        changed();
      }),
    startTotp: () =>
      run(async () => {
        const { secret, uri } = await api.startEnrollment();
        setPanel({ kind: "enrollTotp", secret, uri });
      }),
    confirmTotp: (code: string) =>
      run(async () => {
        await api.confirmEnrollment(code);
        changed();
      }),
    renewCodes: () =>
      run(async () => {
        const { recoveryCodes, offer } = await api.newRecoveryCodes();
        setConfirming(null);
        setPanel({ kind: "codes", codes: recoveryCodes, offer, switched: false });
      }),
    // Any failure but a spent offer keeps the codes on screen: the same offer can be sent again.
    switchCodes: (offer: string) =>
      run(
        async () => {
          await api.confirmRecoveryCodes(offer);
          setPanel((current) =>
            current?.kind === "codes" ? { ...current, switched: true } : current,
          );
          reload();
        },
        (e) => !refusedAs(e, "invalid_offer"),
      ),
    closePanel: () => setPanel(null),
  };

  return { confirming, setConfirming, panel, error, busy, notice, actions };
}

/** 変更には直近 5 分以内の 2 段階目の確認が要る。最後の 1 つは削除できない。 */
export function SecuritySettingsPage({
  api = secondFactorApi,
  webauthn = browserWebAuthn,
  deletionApi = accountApi,
  onSessionChange,
  onAccountDeleted = onSessionChange,
}: {
  api?: SecondFactorApi;
  webauthn?: WebAuthnClient;
  deletionApi?: AccountApi;
  onSessionChange: () => void;
  onAccountDeleted?: () => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const [deleting, setDeleting] = useState(false);
  const { loaded, reload } = useMethods(api, onSessionChange);
  const { confirming, setConfirming, panel, error, busy, notice, actions } = useChanges(
    api,
    webauthn,
    reload,
    onSessionChange,
  );

  if (loaded.status === "loading") {
    return (
      <section class="security-settings">
        <h1>セキュリティ</h1>
        <p class="muted">読み込み中…</p>
      </section>
    );
  }
  if (loaded.status === "failed") {
    return (
      <section class="security-settings">
        <h1>セキュリティ</h1>
        <p role="alert">
          確認方法を読み込めませんでした。{" "}
          <Button variant="ghost" onClick={reload}>
            再読み込み
          </Button>
        </p>
      </section>
    );
  }

  const { methods } = loaded;
  const verified = methods.recentlyVerified;
  const canRemove = methods.passkeys.length + (methods.totp ? 1 : 0) > 1;
  const passkeySupported = webauthn.supported();
  const controls: Controls = {
    canChange: verified && !busy && panel === null,
    canRemove,
    busy,
    confirming,
    setConfirming,
  };

  return (
    <section class="security-settings">
      <h1>セキュリティ</h1>
      <p class="muted">
        Google のサインインのあとに使う 2 段階目の確認方法です。最後の 1 つは削除できません。
        {!canRemove && "ほかの確認方法を登録すると削除できます。"}
      </p>
      {notice?.kind === "removed" && (
        <p class="done-band" role="status">
          <Icon name="check" />
          {notice.subject}削除しました。この端末以外はサインアウトしました。
        </p>
      )}
      {!verified && (
        <ReverifySection
          methods={methods}
          passkeySupported={passkeySupported}
          busy={busy}
          onPasskey={actions.verifyPasskey}
          onCode={actions.verifyCode}
        />
      )}
      <PasskeySection
        passkeys={methods.passkeys}
        supported={passkeySupported}
        controls={controls}
        onRemove={(passkey) => actions.removePasskey(passkey.id, passkey.name)}
        onAdd={actions.startPasskey}
      />
      <TotpSection
        registered={methods.totp}
        controls={controls}
        onRemove={actions.removeTotp}
        onAdd={actions.startTotp}
      />
      <RecoveryCodesSection
        remaining={methods.recoveryCodesRemaining}
        canChange={controls.canChange}
        onRenew={actions.renewCodes}
      />
      <OtherSessionsSection
        asking={confirming?.kind === "others"}
        done={notice?.kind === "othersEnded"}
        busy={busy}
        onAsk={() => setConfirming({ kind: "others" })}
        onCancel={() => setConfirming(null)}
        onConfirm={actions.endOtherSessions}
      />
      {panel && (
        <PanelView
          panel={panel}
          busy={busy}
          onRegisterPasskey={actions.registerPasskey}
          onConfirmTotp={actions.confirmTotp}
          onSwitchCodes={actions.switchCodes}
          onClose={actions.closePanel}
        />
      )}
      <section class="danger-zone">
        <h2>アカウントを削除</h2>
        <p>アカウントと、あなたが持ち主のノートをすべて削除します。取り消せません。</p>
        <Button class="z-button-danger-outline" icon="trash" onClick={() => setDeleting(true)}>
          アカウントを削除
        </Button>
      </section>
      {deleting && (
        <AccountDeletionDialog
          api={deletionApi}
          secondFactor={api}
          webauthn={webauthn}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            markAccountDeleted();
            onAccountDeleted();
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default SecuritySettingsPage;
