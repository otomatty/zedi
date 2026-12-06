import type { JSX } from "hono/jsx/dom/jsx-runtime";
import type { PropsWithChildren } from "hono/jsx/dom";
import { BrandMark, Icon } from "./Icon";

const authSteps = [
  { id: "google", label: "Google" },
  { id: "verify", label: "確認" },
  { id: "notes", label: "ノートへ" },
] as const;

type AuthStep = (typeof authSteps)[number]["id"];

function AuthIllustration() {
  return (
    <svg class="auth-illustration" viewBox="0 0 480 234" aria-hidden="true">
      <g fill="none" stroke="var(--missing-line)" stroke-width="1.4">
        <path d="M167 70 C220 70 193 115 242 115" />
        <path d="M298 140 C298 181 230 177 190 183" />
        <path d="M359 106 C396 106 367 62 395 62" />
      </g>
      <g fill="var(--sheet)" stroke="var(--rule)">
        <rect x="16" y="24" width="152" height="88" rx="11" />
        <rect
          x="240"
          y="81"
          width="120"
          height="70"
          rx="11"
          fill="var(--accent-soft)"
          stroke="var(--accent-line)"
        />
        <rect
          x="390"
          y="31"
          width="84"
          height="57"
          rx="10"
          fill="var(--paper)"
          stroke="var(--missing-line)"
          stroke-dasharray="4 3"
        />
      </g>
      <rect x="58" y="151" width="137" height="73" rx="11" fill="var(--ink)" />
      <g fill="none" stroke-linecap="round" stroke-width="4">
        <path d="M32 45h50 M256 101h38" stroke="var(--accent)" />
        <path
          d="M32 64h112 M32 78h93 M32 92h70 M256 119h84 M256 132h60 M406 59h43"
          stroke="var(--missing-line)"
        />
        <path d="M74 172h47 M74 192h100 M74 205h74" stroke="var(--on-ink)" opacity=".75" />
      </g>
    </svg>
  );
}

/** Two keyholes: Google is done, the second step is the one in front of the user. */
function VerifyIllustration() {
  return (
    <svg class="auth-illustration" viewBox="0 0 480 234" aria-hidden="true">
      <g fill="var(--sheet)" stroke="var(--rule)">
        <rect x="140" y="16" width="200" height="124" rx="11" />
      </g>
      <g fill="none" stroke-linecap="round" stroke-width="4">
        <path d="M164 42h60" stroke="var(--accent)" />
        <path d="M164 62h152 M164 78h120 M164 94h138" stroke="var(--missing-line)" />
      </g>
      <path d="M150 190h180" fill="none" stroke="var(--missing-line)" stroke-width="1.4" />
      <g stroke-width="1.4">
        <rect
          x="86"
          y="158"
          width="64"
          height="64"
          rx="11"
          fill="var(--ok-soft)"
          stroke="var(--ok)"
        />
        <rect
          x="330"
          y="158"
          width="64"
          height="64"
          rx="11"
          fill="var(--accent-soft)"
          stroke="var(--accent)"
        />
      </g>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.2">
        <path d="m106 190 8 8 15-16" stroke="var(--ok)" />
        <circle cx="362" cy="184" r="7" stroke="var(--accent)" />
        <path d="M362 192v14" stroke="var(--accent)" />
      </g>
    </svg>
  );
}

/** Shares the authentication introduction and progress. / 認証画面で紹介と進行状況を共用する。 */
export function AuthLayout({ step, children }: PropsWithChildren<{ step: AuthStep }>): JSX.Element {
  const current = authSteps.findIndex(({ id }) => id === step);

  return (
    <main class="auth-layout">
      <div class="auth-intro">
        <div class="auth-brand">
          <BrandMark />
          <span>Zedi</span>
        </div>
        {step === "verify" ? (
          <>
            <p class="auth-headline">
              ノートを、
              <br />2 つの鍵で守る。
            </p>
            <VerifyIllustration />
          </>
        ) : (
          <>
            <p class="auth-headline">
              書いたものが、
              <br />
              つながっていく。
            </p>
            <p class="auth-lead">
              1 つの考えに 1 ページ。<span>[リンク]</span>{" "}
              でつなぐと、関係のあるページが下に集まります。オフラインでも書けて、仲間と同時に編集できます。
            </p>
            <AuthIllustration />
          </>
        )}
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
