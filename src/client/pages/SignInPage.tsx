import type { HtmlEscapedString } from "hono/utils/html";
import { useEffect, useRef, useState } from "hono/jsx/dom";
import { STAGING_GATE_MAX_AGE_DAYS, STAGING_GATE_PATH } from "../../shared/stagingGate";
import { AuthLayout } from "../ui/AuthLayout";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { TextField } from "../ui/TextField";
import { takeAccountDeletedNotice } from "../lib/accountDeleted";
import { takeSignInEndedNotice } from "../lib/signInEnded";
import { signInReturnPath } from "../lib/returnPath";

export interface SignInOptions {
  google: boolean;
  testIdp: boolean;
}

type Provider = "google" | "test-idp";

async function fetchSignInOptions(): Promise<SignInOptions> {
  const res = await fetch("/api/sign-in-options");
  if (!res.ok) throw new Error(`sign-in options: ${res.status}`);
  return (await res.json()) as SignInOptions;
}

async function startSocialSignIn(provider: Provider, returnTo: string): Promise<void> {
  const { authClient } = await import("../authClient");
  const { error } = await authClient.signIn.social({ provider, callbackURL: returnTo });
  if (error) throw new Error(error.message);
}

async function postPassphrase(passphrase: string): Promise<boolean> {
  const res = await fetch(STAGING_GATE_PATH, {
    method: "POST",
    body: new URLSearchParams({ passphrase }),
  });
  if (res.ok) return true;
  if (res.status === 401) return false;
  throw new Error(`staging gate: ${res.status}`);
}

function StagingGateForm({
  submitPassphrase,
  onPassed,
}: {
  submitPassphrase: (passphrase: string) => Promise<boolean>;
  onPassed?: () => void;
}) {
  const [state, setState] = useState<"idle" | "sending" | "wrong" | "failed">("idle");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, []);

  const send = async (event: Event) => {
    event.preventDefault();
    if (state === "sending") return;
    const value = new FormData(event.currentTarget as HTMLFormElement).get("passphrase");
    setState("sending");
    try {
      if (await submitPassphrase(typeof value === "string" ? value : "")) {
        setState("idle");
        onPassed?.();
      } else setState("wrong");
    } catch {
      setState("failed");
    }
  };

  return (
    <>
      <span class="staging-badge">
        <Icon name="lock" size={14} />
        ステージング環境
      </span>
      <p>開発チーム向けの検証環境です。共有された合言葉を入力してください。</p>
      <form ref={form} class="staging-form" onSubmit={send}>
        <TextField
          id="staging-passphrase"
          label="合言葉"
          type="password"
          name="passphrase"
          autocomplete="current-password"
          required
          aria-invalid={state === "wrong" ? "true" : undefined}
          aria-describedby={state === "wrong" ? "staging-passphrase-error" : undefined}
          data-testid="staging-passphrase"
        />
        <Button
          variant="primary"
          type="submit"
          disabled={state === "sending"}
          data-testid="staging-passphrase-submit"
        >
          進む
        </Button>
      </form>
      {state === "wrong" && (
        <p role="alert" id="staging-passphrase-error">
          合言葉が違います。
        </p>
      )}
      {state === "failed" && (
        <p role="alert">合言葉を確認できませんでした。時間をおいて再度お試しください。</p>
      )}
      <p class="staging-note">
        {`一度通ると、このブラウザでは ${STAGING_GATE_MAX_AGE_DAYS} 日間入力を省けます。合言葉がわからないときは管理者に確認してください。`}
      </p>
    </>
  );
}

/** 本番以外ではテスト用 IdP も有効になることがある。 */
export function SignInPage({
  loadOptions = fetchSignInOptions,
  startSignIn = startSocialSignIn,
  stagingGate = false,
  onStagingGatePassed,
  submitPassphrase = postPassphrase,
}: {
  stagingGate?: boolean;
  onStagingGatePassed?: () => void;
  submitPassphrase?: (passphrase: string) => Promise<boolean>;
  loadOptions?: () => Promise<SignInOptions>;
  startSignIn?: (provider: Provider, returnTo: string) => Promise<void>;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const [options, setOptions] = useState<SignInOptions | "loading" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<Provider | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  // 両方の印を消し、アカウント削除の案内を先に出す。
  const [notice, setNotice] = useState<"deleted" | "ended" | null>(() => {
    const deleted = takeAccountDeletedNotice();
    const ended = takeSignInEndedNotice();
    return deleted ? "deleted" : ended ? "ended" : null;
  });

  // 合言葉欄の間にセッションが切れていると、通したあとの印は付け直されない同じ画面に残る。
  const gatedRef = useRef(stagingGate);
  useEffect(() => {
    if (gatedRef.current && !stagingGate && takeSignInEndedNotice()) {
      setNotice((current) => current ?? "ended");
    }
    gatedRef.current = stagingGate;
  }, [stagingGate]);

  useEffect(() => {
    if (stagingGate) return;
    let active = true;
    setOptions("loading");
    loadOptions().then(
      (loaded) => active && setOptions(loaded),
      () => active && setOptions("error"),
    );
    return () => {
      active = false;
    };
  }, [attempt, loadOptions, stagingGate]);

  const signIn = async (provider: Provider) => {
    setPending(provider);
    setStartFailed(false);
    try {
      await startSignIn(
        provider,
        signInReturnPath(window.location.pathname, window.location.search),
      );
    } catch {
      setStartFailed(true);
      setPending(null);
    }
  };

  const shown = stagingGate ? "loading" : options;

  return (
    <AuthLayout step="google">
      <h1>Zedi にサインイン</h1>
      {notice === "deleted" && (
        <p class="done-band" role="status">
          <Icon name="check" />
          アカウントを削除しました。ご利用ありがとうございました。
        </p>
      )}
      {notice === "ended" && (
        <p class="done-band is-neutral" role="status">
          <Icon name="info" />
          サインインが終わりました。もう一度サインインしてください。
        </p>
      )}
      {stagingGate && (
        <StagingGateForm submitPassphrase={submitPassphrase} onPassed={onStagingGatePassed} />
      )}
      {shown === "error" && (
        <p role="alert">
          サインインの方法を読み込めませんでした。{" "}
          <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
            再読み込み
          </Button>
        </p>
      )}
      {typeof shown === "object" && !shown.google && !shown.testIdp && (
        <p role="alert">利用できるサインインの方法がありません。管理者に連絡してください。</p>
      )}
      {typeof shown === "object" && shown.google && (
        <Button
          variant="primary"
          icon="globe"
          disabled={pending !== null}
          onClick={() => signIn("google")}
          data-testid="sign-in-google"
        >
          Google で続ける
        </Button>
      )}
      {typeof shown === "object" && shown.google && (
        <p class="auth-hint">
          <Icon name="plus" size={14} />
          はじめてでも同じボタンで登録
        </p>
      )}
      {typeof shown === "object" && shown.testIdp && (
        <div class="auth-dev">
          <span class="auth-dev-label">開発用</span>
          <Button
            disabled={pending !== null}
            onClick={() => signIn("test-idp")}
            data-testid="sign-in-test-idp"
          >
            テスト用 IdP でサインイン
          </Button>
        </div>
      )}
      {startFailed && (
        <p role="alert">サインインを開始できませんでした。時間をおいて再度お試しください。</p>
      )}
    </AuthLayout>
  );
}
