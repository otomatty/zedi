import type { JSX } from "hono/jsx/dom/jsx-runtime";
import type { PropsWithChildren } from "hono/jsx/dom";
import { AuthNetwork } from "./AuthNetwork";
import { BrandMark, Icon } from "./Icon";

const authSteps = [
  { id: "google", label: "Google" },
  { id: "verify", label: "確認" },
  { id: "notes", label: "ノートへ" },
] as const;

type AuthStep = (typeof authSteps)[number]["id"];

/** Shares the network backdrop and the progress steps. / 認証画面でネットワークの背景と進行状況を共用する。 */
export function AuthLayout({ step, children }: PropsWithChildren<{ step: AuthStep }>): JSX.Element {
  const current = authSteps.findIndex(({ id }) => id === step);

  return (
    <main class="auth-layout">
      <div class="auth-intro">
        <div class="auth-brand">
          <BrandMark />
          <span>Zedi</span>
        </div>
        <AuthNetwork />
      </div>
      <div class="auth-panel">
        <ol class="auth-steps" role="list" aria-label="サインインの手順">
          {authSteps.map(({ id, label }, index) => (
            <li
              key={id}
              aria-current={index === current ? "step" : undefined}
              data-done={index < current ? "true" : undefined}
            >
              <span class="auth-step-marker" aria-hidden="true">
                {index < current ? <Icon name="check" size={14} /> : index + 1}
              </span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <div class="auth-content">{children}</div>
      </div>
    </main>
  );
}
