import type { HtmlEscapedString } from "hono/utils/html";
import { useEffect, useState } from "hono/jsx/dom";
import { AuthLayout } from "../ui/AuthLayout";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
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

/** 本番以外ではテスト用 IdP も有効になることがある。 */
export function SignInPage({
  loadOptions = fetchSignInOptions,
  startSignIn = startSocialSignIn,
}: {
  loadOptions?: () => Promise<SignInOptions>;
  startSignIn?: (provider: Provider, returnTo: string) => Promise<void>;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const [options, setOptions] = useState<SignInOptions | "loading" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<Provider | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  // 両方の印を消し、アカウント削除の案内を先に出す。
  const [notice] = useState<"deleted" | "ended" | null>(() => {
    const deleted = takeAccountDeletedNotice();
    const ended = takeSignInEndedNotice();
    return deleted ? "deleted" : ended ? "ended" : null;
  });

  useEffect(() => {
    let active = true;
    setOptions("loading");
    loadOptions().then(
      (loaded) => active && setOptions(loaded),
      () => active && setOptions("error"),
    );
    return () => {
      active = false;
    };
  }, [attempt, loadOptions]);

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
      {options === "error" && (
        <p role="alert">
          サインインの方法を読み込めませんでした。{" "}
          <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
            再読み込み
          </Button>
        </p>
      )}
      {typeof options === "object" && !options.google && !options.testIdp && (
        <p role="alert">利用できるサインインの方法がありません。管理者に連絡してください。</p>
      )}
      {typeof options === "object" && options.google && (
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
      {typeof options === "object" && options.google && (
        <p class="auth-hint">
          <Icon name="plus" size={14} />
          はじめてでも同じボタンで登録
        </p>
      )}
      {typeof options === "object" && options.testIdp && (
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
