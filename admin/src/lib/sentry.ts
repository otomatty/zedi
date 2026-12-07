/** `VITE_ADMIN_SENTRY_DSN` が未設定なら何もしない。 */
import * as Sentry from "@sentry/react";

let initialized = false;

/** 多重呼び出しは無視する。初期化したときだけ true。 */
export function initSentry(): boolean {
  if (initialized) return false;
  const dsn = import.meta.env.VITE_ADMIN_SENTRY_DSN?.trim();
  if (!dsn) return false;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    // 管理画面でも PII の自動付与は禁止する（サーバ側と同じポリシー）。
    // Mirror the server-side policy: no automatic PII attachment.
    sendDefaultPii: false,
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
  });

  initialized = true;
  return true;
}

/** `extra` のみ受け付ける（テストでモックしやすくするため）。 */
export interface CaptureExtras {
  extra?: Record<string, unknown>;
}

export function captureException(error: unknown, context?: CaptureExtras): void {
  Sentry.captureException(error, context);
}

export { Sentry };
