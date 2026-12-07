/** `VITE_SENTRY_DSN_WEB` が未設定なら no-op(本番以外のビルドに DSN を載せないため)。 */
import * as Sentry from "@sentry/react";

let initialized = false;

export function initSentry(): boolean {
  if (initialized) return false;
  const dsn = import.meta.env.VITE_SENTRY_DSN_WEB?.trim();
  if (!dsn) return false;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    // PII（メール・IP 等）の自動付与は禁止する。サーバ側 (`server/api/src/lib/sentry.ts`)
    // と同じポリシーを採る。
    // Disable automatic PII (email/IP) attachment to mirror the server-side policy.
    sendDefaultPii: false,
    // Phase 1 はトレースサンプリングを行わない（必要になれば後続で調整）。
    // Phase 1 leaves performance tracing off; revisit when we need it.
    tracesSampleRate: 0,
    // SPA でのロード負荷を避けるため、デバッグ用の Replay は導入しない。
    // No Session Replay in Phase 1 to keep the bundle small.
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
  });

  initialized = true;
  return true;
}

export interface CaptureExtras {
  extra?: Record<string, unknown>;
}

export function captureException(error: unknown, context?: CaptureExtras): void {
  Sentry.captureException(error, context);
}

export { Sentry };
