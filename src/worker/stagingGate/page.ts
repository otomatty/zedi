import { TOKEN_MAX_AGE } from "./token";

export const GATE_PATH = "/__staging-gate";

const accessDays = TOKEN_MAX_AGE / (24 * 60 * 60);

// ゲート通過前はアプリのアセットを取得できないため、スタイルと図を埋め込む。
const brand = `<svg width="30" height="30" viewBox="0 0 28 28" aria-hidden="true">
        <rect width="28" height="28" rx="7" fill="var(--ink)"/>
        <path d="M11.5 8H8.5v12h3M16.5 8h3v12h-3" fill="none" stroke="var(--on-ink)" stroke-width="2"/>
      </svg>
      <span>Zedi</span>
      <span class="gate-badge" lang="en">STAGING</span>`;

const styles = `<style>
    :root {
      --paper: #f4f4f1;
      --sheet: #ffffff;
      --ink: #1e2230;
      --ink-2: #4f5566;
      --ink-3: #646a7c;
      --rule: #e1e2e5;
      --rule-strong: #d4d6da;
      --accent: #2b47b9;
      --missing-line: #a9b3de;
      --warn: #8a5300;
      --warn-soft: #fbf0da;
      --danger: #b42318;
      --on-ink: #fff;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --paper: #12151a;
        --sheet: #1a1e25;
        --ink: #e6e9ee;
        --ink-2: #b4bac6;
        --ink-3: #9aa3b0;
        --rule: #2c323c;
        --rule-strong: #444d5a;
        --accent: #a5b0ff;
        --missing-line: #606caa;
        --warn: #fbbf24;
        --warn-soft: #3c2e17;
        --danger: #f87171;
        --on-ink: var(--paper);
      }
    }
    * {
      box-sizing: border-box;
    }
    body {
      display: flex;
      min-height: 100dvh;
      margin: 0;
      background: var(--paper);
      color: var(--ink);
      font-family: "IBM Plex Sans JP", "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif;
    }
    h1, p {
      margin: 0;
    }
    .gate-intro {
      flex: 999 1 560px;
      min-width: 0;
      padding: 56px 64px;
      position: relative;
      overflow: hidden;
      background-image: radial-gradient(circle, var(--rule-strong) 1.6px, transparent 1.8px);
      background-size: 40px 40px;
      background-position: 20px 20px;
    }
    .gate-brand {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 10px;
      width: max-content;
      background: var(--paper);
      box-shadow: 0 0 0 6px var(--paper);
      font-size: 28px;
      font-weight: 800;
      line-height: 1;
    }
    .gate-brand-mobile {
      display: none;
    }
    .gate-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--warn-soft);
      color: var(--warn);
      font-size: 12px;
      font-weight: 600;
      line-height: 1.5;
    }
    .gate-brand .gate-badge {
      font-weight: 700;
      letter-spacing: .04em;
    }
    .gate-network {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 100%;
      max-width: 760px;
      transform: translate(-50%, -50%);
    }
    .gate-network path {
      fill: none;
      stroke: var(--missing-line);
      stroke-width: 2;
    }
    .gate-network rect {
      fill: var(--sheet);
      stroke: var(--ink);
      stroke-width: 2;
    }
    .gate-network .gate-network-highlight {
      stroke: var(--accent);
      stroke-width: 3;
    }
    .gate-network .gate-network-node-accent {
      fill: var(--accent);
    }
    .gate-panel {
      flex: 1 1 420px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 28px;
      padding: 56px 48px;
      border-inline-start: 1px solid var(--rule);
      background: var(--sheet);
    }
    .gate-panel > .gate-badge {
      align-self: flex-start;
    }
    .gate-heading, .gate-form {
      display: grid;
      gap: 12px;
    }
    .gate-heading h1 {
      font-size: 30px;
      font-weight: 800;
      line-height: 1.35;
    }
    .gate-description {
      color: var(--ink-2);
      font-size: 14px;
      line-height: 1.7;
    }
    .gate-translation, .gate-note {
      color: var(--ink-3);
      font-size: 12px;
      line-height: 1.7;
    }
    .gate-error {
      padding: 8px 12px;
      border-inline-start: 3px solid var(--danger);
      border-radius: 6px;
      background: var(--paper);
      color: var(--danger);
      font-size: 14px;
    }
    .gate-error-en {
      display: block;
    }
    .gate-field {
      display: grid;
      gap: 6px;
      color: var(--ink-2);
      font-size: 13px;
    }
    .gate-field input {
      min-width: 0;
      height: 40px;
      padding: 0 11px;
      border: 1px solid var(--rule-strong);
      border-radius: 9px;
      background: var(--sheet);
      color: var(--ink);
      font: inherit;
    }
    .gate-field input[aria-invalid="true"] {
      border-color: var(--danger);
    }
    .gate-form button {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 44px;
      border: 1px solid var(--ink);
      border-radius: 10px;
      background: var(--ink);
      color: var(--on-ink);
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .gate-form :is(input, button):focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .gate-note {
      padding-top: 12px;
      border-top: 1px solid var(--rule);
    }
    @media (max-width: 899.98px) {
      .gate-intro {
        display: none;
      }
      .gate-panel {
        padding: 40px 24px;
        border-inline-start: 0;
      }
      .gate-brand-mobile {
        display: flex;
        background: var(--sheet);
        box-shadow: none;
        font-size: 20px;
      }
    }
  </style>`;

const network = `<svg class="gate-network" viewBox="0 0 760 500" aria-hidden="true">
      <path d="M400 220 250 115 100 200 185 340 340 395 535 345 670 250 570 130M185 340 400 220 535 345M400 220 340 395M250 115 360 55M570 130 610 60M535 345 620 425"/>
      <path class="gate-network-highlight" d="M400 220 570 130"/>
      <rect x="88" y="188" width="24" height="24" rx="6"/>
      <rect x="238" y="103" width="24" height="24" rx="6"/>
      <rect x="348" y="43" width="24" height="24" rx="6"/>
      <rect class="gate-network-node-accent" x="388" y="208" width="24" height="24" rx="6"/>
      <rect class="gate-network-node-accent" x="558" y="118" width="24" height="24" rx="6"/>
      <rect x="598" y="48" width="24" height="24" rx="6"/>
      <rect x="658" y="238" width="24" height="24" rx="6"/>
      <rect x="523" y="333" width="24" height="24" rx="6"/>
      <rect x="608" y="413" width="24" height="24" rx="6"/>
      <rect x="328" y="383" width="24" height="24" rx="6"/>
      <rect x="173" y="328" width="24" height="24" rx="6"/>
    </svg>`;

const lockIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <rect x="5" y="10.5" width="14" height="9.5" rx="2"/>
        <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>
      </svg>`;

const arrowIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12h14m-6-6 6 6-6 6"/>
        </svg>`;

const passphraseErrorId = "passphrase-error";
const errorMessage = `<p class="gate-error" role="alert" id="${passphraseErrorId}">合言葉が違います。 <span class="gate-error-en" lang="en">Incorrect passphrase.</span></p>`;
const invalidPassphraseAttributes = ` aria-invalid="true" aria-describedby="${passphraseErrorId}"`;

export function renderGatePage(next: string, incorrect: boolean): string {
  const escapedNext = next
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta name="color-scheme" content="light dark">
  <title>ステージングへのアクセス | Zedi</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+JP:wght@400;500;600;700&amp;display=swap">
  ${styles}
</head>
<body>
  <div class="gate-intro">
    <div class="gate-brand">${brand}</div>
    ${network}
  </div>
  <main class="gate-panel">
    <div class="gate-brand gate-brand-mobile">${brand}</div>
    <span class="gate-badge">
      ${lockIcon}
      ステージング環境
    </span>
    <div class="gate-heading">
      <h1>ステージングへの<br>アクセス</h1>
      <p class="gate-description">開発チーム向けの検証環境です。共有された合言葉を入力してください。</p>
      <p class="gate-translation" lang="en">Staging access — enter the passphrase to continue.</p>
    </div>
    ${incorrect ? errorMessage : ""}
    <form class="gate-form" method="post" action="${GATE_PATH}">
      <div class="gate-field">
        <label for="passphrase">合言葉 <span lang="en">/ Passphrase</span></label>
        <input type="password" name="passphrase" id="passphrase" autocomplete="current-password" autofocus required${incorrect ? invalidPassphraseAttributes : ""}>
      </div>
      <input type="hidden" name="next" value="${escapedNext}">
      <button type="submit">
        進む
        ${arrowIcon}
      </button>
    </form>
    <p class="gate-note">一度通ると、このブラウザでは ${accessDays} 日間入力を省けます。合言葉がわからないときは管理者に確認してください。</p>
  </main>
</body>
</html>`;
}
