import { SecondFactorError } from "../secondFactorApi";
import { passkeyFailure, type PasskeyFailure } from "./webauthn";

export class PasskeyPromptError extends Error {
  constructor(readonly failure: PasskeyFailure) {
    super(failure);
  }
}

export const refusedAs = (error: unknown, reason: SecondFactorError["reason"]): boolean =>
  error instanceof SecondFactorError && error.reason === reason;

const PROMPT_MESSAGES: Record<PasskeyFailure, string> = {
  cancelled: "パスキーの操作が取り消されました。もう一度お試しください。",
  alreadyRegistered: "この端末のパスキーはすでに登録されています。",
  failed: "パスキーを使えませんでした。別の方法をお試しください。",
};

const REFUSAL_MESSAGES: Partial<Record<SecondFactorError["reason"], string>> = {
  invalid_code: "コードが正しくありません。もう一度入力してください。",
  invalid_passkey: "パスキーを確認できませんでした。もう一度お試しください。",
  no_pending_registration: "パスキーを確認できませんでした。もう一度お試しください。",
  reverification_required:
    "確認してから時間が経ったため、この操作はできません。もう一度確認してください。",
  last_factor: "最後の確認方法は削除できません。先に別の方法を登録してください。",
  not_found: "見つかりませんでした。画面を読み込み直してください。",
  invalid_offer:
    "時間が経ったため切り替えられませんでした。前のコードはそのまま使えます。もう一度作り直してください。",
};

export function messageFor(error: unknown): string {
  if (error instanceof PasskeyPromptError) return PROMPT_MESSAGES[error.failure];
  if (error instanceof SecondFactorError) {
    if (error.reason === "too_many_attempts") {
      const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 15 * 60) / 60));
      return `試行回数が上限に達しました。${minutes} 分ほど待ってから再度お試しください。`;
    }
    const message = REFUSAL_MESSAGES[error.reason];
    if (message) return message;
  }
  return "確認できませんでした。時間をおいて再度お試しください。";
}

export async function prompt<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new PasskeyPromptError(passkeyFailure(error));
  }
}
