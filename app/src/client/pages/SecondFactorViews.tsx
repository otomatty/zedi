import type { HtmlEscapedString } from "hono/utils/html";
import { useEffect, useId, useRef, useState } from "hono/jsx/dom";
import { qrCode } from "../lib/qrCode";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { TextField } from "../ui/TextField";

/** Splits a Base32 secret into groups of four so it can be typed by hand. */
const grouped = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

function QrCode({ text }: { text: string }) {
  const { size, path } = qrCode(text);
  return (
    <svg
      role="img"
      aria-label="認証アプリ用の QR コード"
      class="qr-code"
      viewBox={`0 0 ${size} ${size}`}
      width="200"
      height="200"
      shape-rendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

function CodeForm({
  label,
  button,
  numeric,
  busy,
  testId,
  onSubmit,
}: {
  label: string;
  button: string;
  numeric: boolean;
  /** Keeps the form from being sent (a request in flight, or a step still to do). */
  busy: boolean;
  testId: string;
  onSubmit: (code: string) => void;
}) {
  const id = useId();
  return (
    <form
      class={numeric ? "factor-code-form factor-code-numeric" : "factor-code-form"}
      onSubmit={(event: Event) => {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget as HTMLFormElement;
        onSubmit(String(new FormData(form).get("code") ?? ""));
      }}
    >
      <TextField
        id={id}
        label={label}
        name="code"
        required
        autocomplete={numeric ? "one-time-code" : "off"}
        inputmode={numeric ? "numeric" : "text"}
        data-testid={testId}
      />
      <Button variant="primary" type="submit" disabled={busy} data-testid={`${testId}-submit`}>
        {button}
      </Button>
    </form>
  );
}

/** A small label with an icon. / アイコンつきの小さなラベル。 */
function Chip({ icon, children }: { icon?: IconName; children: string }) {
  return (
    <span class="factor-chip">
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  );
}

/** Saves the codes as a text file, one per line. */
function downloadCodes(codes: string[]) {
  const url = URL.createObjectURL(new Blob([`${codes.join("\n")}\n`], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "zedi-recovery-codes.txt";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * The recovery codes of a first factor, with the "saved" tick the next step waits for. Renders
 * nothing (and counts as saved) when a method is added and no codes come with it.
 * 最初の確認方法の復旧用コードと「保存しました」のチェック。コードがなければ何も出さない。
 */
function useRecoveryCodes(codes: string[] | undefined) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = (list: string[]) => {
    // Copying is a convenience: without a clipboard (or when it refuses) nothing happens.
    navigator.clipboard?.writeText(list.join("\n")).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 2000);
      },
      () => {},
    );
  };
  const view = codes ? (
    <section class="recovery-sheet">
      <div class="recovery-head">
        <Icon name="key" size={22} />
        <h2>復旧用コード</h2>
        <span class="factor-badge factor-badge-warn">今だけ表示</span>
      </div>
      <div class="factor-chips">
        <Chip icon="lock">端末をなくしたときの予備</Chip>
        <Chip icon="check">1 つにつき 1 回だけ使える</Chip>
      </div>
      <ol aria-label="復旧用コード" class="recovery-codes" data-testid="recovery-codes">
        {codes.map((code) => (
          <li>{code}</li>
        ))}
      </ol>
      <div class="recovery-actions">
        <Button
          size="sm"
          icon={copied ? "check" : "copy"}
          onClick={() => copy(codes)}
          data-testid="recovery-codes-copy"
        >
          {copied ? "コピーしました" : "コピー"}
        </Button>
        <Button
          size="sm"
          icon="download"
          onClick={() => downloadCodes(codes)}
          data-testid="recovery-codes-download"
        >
          ダウンロード
        </Button>
      </div>
      <label class="checkbox recovery-confirm">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event: Event) => setSaved((event.target as HTMLInputElement).checked)}
          data-testid="recovery-codes-saved"
        />
        復旧用コードを保存しました
      </label>
    </section>
  ) : null;
  return { saved: !codes || saved, view, hasCodes: Boolean(codes) };
}

/** One choice card of the first-time screen. */
function FactorChoice({
  icon,
  title,
  name,
  chips,
  primary,
  badge,
  busy,
  onClick,
  testId,
}: {
  icon: IconName;
  title: string;
  name: string;
  chips: string[];
  primary: boolean;
  badge?: string;
  busy: boolean;
  onClick: () => void;
  testId: string;
}) {
  const chipsId = useId();
  return (
    <button
      type="button"
      class={primary ? "factor-choice factor-choice-primary" : "factor-choice"}
      disabled={busy}
      onClick={onClick}
      aria-label={name}
      aria-describedby={chipsId}
      data-testid={testId}
    >
      <span class="factor-choice-icon">
        <Icon name={icon} size={28} />
      </span>
      {badge && <span class="factor-badge factor-badge-accent">{badge}</span>}
      <span class="factor-choice-title">{title}</span>
      <span class="factor-chips" id={chipsId}>
        {chips.map((chip) => (
          <Chip>{chip}</Chip>
        ))}
      </span>
    </button>
  );
}

/** The first time: a passkey (recommended where the browser supports it) or an authenticator app. */
export function ChooseView({
  passkeySupported,
  busy,
  onPasskey,
  onTotp,
}: {
  passkeySupported: boolean;
  busy: boolean;
  onPasskey: () => void;
  onTotp: () => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  return (
    <div class="factor-view">
      <p class="muted">確認に使う方法を 1 つ登録します</p>
      <div class="factor-choices">
        {passkeySupported && (
          <FactorChoice
            icon="fingerprint"
            title="パスキーを登録する"
            name="パスキーを登録する（おすすめ）"
            chips={["指紋", "顔", "画面ロック"]}
            primary
            badge="おすすめ"
            busy={busy}
            onClick={onPasskey}
            testId="choose-passkey"
          />
        )}
        <FactorChoice
          icon="phone"
          title="認証アプリを使う"
          name="認証アプリを使う"
          chips={["6 桁のコード"]}
          primary={!passkeySupported}
          busy={busy}
          onClick={onTotp}
          testId="choose-totp"
        />
      </div>
    </div>
  );
}

/** Registering an authenticator app: QR code, secret, the first factor's codes, first code. */
export function TotpEnrollView({
  secret,
  uri,
  recoveryCodes,
  busy,
  onSubmit,
}: {
  secret: string;
  uri: string;
  recoveryCodes?: string[];
  busy: boolean;
  onSubmit: (code: string) => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const codes = useRecoveryCodes(recoveryCodes);
  return (
    <div class="factor-view">
      <ol class="factor-steps">
        <li>
          <h2>認証アプリで読み取る</h2>
          <div class="factor-scan">
            <QrCode text={uri} />
            <div class="factor-scan-side">
              <div class="factor-chips">
                <Chip>Google Authenticator</Chip>
                <Chip>1Password</Chip>
              </div>
              <a href={uri}>この端末の認証アプリで開く</a>
              <div class="factor-key">
                <span class="muted">手入力用のキー</span>
                <code data-testid="totp-secret">{grouped(secret)}</code>
              </div>
            </div>
          </div>
        </li>
        <li>
          <h2>表示された 6 桁を入力</h2>
          {codes.view}
          <div class={codes.saved ? undefined : "factor-step-locked"}>
            <CodeForm
              label="6 桁のコード"
              button="登録する"
              numeric
              busy={busy || !codes.saved}
              testId="totp-code"
              onSubmit={onSubmit}
            />
          </div>
        </li>
      </ol>
    </div>
  );
}

/** Registering a passkey: the first factor's codes, then the browser's prompt. */
export function PasskeyEnrollView({
  recoveryCodes,
  busy,
  onRegister,
}: {
  recoveryCodes?: string[];
  busy: boolean;
  onRegister: () => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const codes = useRecoveryCodes(recoveryCodes);
  const tiles: [IconName, string][] = [
    ["fingerprint", "指紋"],
    ["face", "顔"],
    ["lock", "画面ロック"],
  ];
  return (
    <div class="factor-view">
      <p class="muted">この端末で、いつもの解除方法を使います</p>
      <div class="factor-tiles">
        {tiles.map(([icon, label]) => (
          <span class="factor-tile">
            <Icon name={icon} size={26} />
            {label}
          </span>
        ))}
      </div>
      {codes.hasCodes && (
        <p class="factor-flow" aria-hidden="true">
          <span data-done={codes.saved ? "true" : undefined}>
            {codes.saved ? <Icon name="check" size={14} /> : "①"} コードを保存
          </span>
          <span>→</span>
          <span>② パスキーを登録</span>
        </p>
      )}
      {codes.view}
      <Button
        variant="primary"
        icon="fingerprint"
        disabled={busy || !codes.saved}
        onClick={onRegister}
        data-testid="passkey-register"
      >
        パスキーを登録
      </Button>
    </div>
  );
}

/** After the first method: suggests registering the other one too. */
export function SuggestView({
  other,
  busy,
  onAdd,
  onLater,
}: {
  other: "passkey" | "totp";
  busy: boolean;
  onAdd: () => void;
  onLater: () => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  return (
    <div class="factor-view">
      <div class="factor-tiles">
        <span class="factor-tile factor-tile-done">
          <Icon name="check" size={26} />
          登録済み
        </span>
        <span class="factor-tile factor-tile-spare">
          <Icon name="plus" size={26} />
          予備
        </span>
      </div>
      <p class="muted">もう 1 つあると、端末をなくしても安心です</p>
      <Button variant="primary" disabled={busy} onClick={onAdd} data-testid="suggest-add">
        {other === "passkey" ? "パスキーも登録する" : "認証アプリも登録する"}
      </Button>
      <Button variant="ghost" onClick={onLater} data-testid="suggest-later">
        あとで
      </Button>
    </div>
  );
}

/** One way to pass the second step. */
export type VerifyMethod = "passkey" | "totp" | "recovery";

/** Signing in again: the chosen method, and buttons for the user's other ones. */
export function VerifyView({
  method,
  available,
  busy,
  onPasskey,
  onCode,
  onSwitch,
}: {
  method: VerifyMethod;
  available: Record<VerifyMethod, boolean>;
  busy: boolean;
  onPasskey: () => void;
  onCode: (code: string) => void;
  onSwitch: (method: VerifyMethod) => void;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const links: [VerifyMethod, string, IconName][] = [
    ["passkey", "パスキーを使う", "fingerprint"],
    ["totp", "認証アプリのコードを使う", "phone"],
    ["recovery", "復旧用コードを使う", "key"],
  ];
  const others = links.filter(([other]) => other !== method && available[other]);
  const lead: Record<VerifyMethod, [IconName, string]> = {
    passkey: ["fingerprint", "登録したパスキーで確認"],
    totp: ["phone", "認証アプリの 6 桁を入力"],
    recovery: ["key", "保存した復旧用コードを 1 つ入力"],
  };
  const [leadIcon, leadText] = lead[method];
  return (
    <div class="factor-view">
      <div class="verify-lead">
        <span class="verify-lead-icon">
          <Icon name={leadIcon} size={26} />
        </span>
        <p>{leadText}</p>
        {method === "recovery" && <Chip>1 回限り</Chip>}
      </div>
      {method === "passkey" && (
        <Button variant="primary" disabled={busy} onClick={onPasskey} data-testid="passkey-verify">
          パスキーで確認
        </Button>
      )}
      {method === "totp" && (
        <CodeForm
          label="6 桁のコード"
          button="確認する"
          numeric
          busy={busy}
          testId="totp-code"
          onSubmit={onCode}
        />
      )}
      {method === "recovery" && (
        <CodeForm
          label="復旧用コード"
          button="確認する"
          numeric={false}
          busy={busy}
          testId="recovery-code"
          onSubmit={onCode}
        />
      )}
      {others.length > 0 && (
        <div class="verify-others">
          <p class="verify-others-title">別の方法</p>
          <div class="factor-chips">
            {others.map(([other, label, icon]) => (
              <Button size="sm" icon={icon} onClick={() => onSwitch(other)}>
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
