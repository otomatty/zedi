import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "./lib/webauthn";

export interface SecondFactorStatus {
  verified: boolean;
  totp: boolean;
  passkeys: number;
  recoveryCodesRemaining: number;
}

export interface PasskeySummary {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface SecondFactorMethods {
  passkeys: PasskeySummary[];
  totp: boolean;
  recoveryCodesRemaining: number;
  /** 変更できる程度に直近で 2 段階目を通ったか。 */
  recentlyVerified: boolean;
}

export type SecondFactorRefusal =
  | "invalid_code"
  | "too_many_attempts"
  | "unauthorized"
  | "already_enrolled"
  | "not_enrolled"
  | "no_pending_enrollment"
  | "invalid_passkey"
  | "no_pending_registration"
  | "reverification_required"
  | "second_factor_required"
  | "last_factor"
  | "not_found"
  | "invalid_offer"
  | "unexpected";

const KNOWN = new Set<string>([
  "invalid_code",
  "too_many_attempts",
  "unauthorized",
  "already_enrolled",
  "not_enrolled",
  "no_pending_enrollment",
  "invalid_passkey",
  "no_pending_registration",
  "reverification_required",
  "second_factor_required",
  "last_factor",
  "not_found",
  "invalid_offer",
]);

export class SecondFactorError extends Error {
  /** `retryAfterSeconds` は `Retry-After` の値（秒）。 */
  constructor(
    readonly reason: SecondFactorRefusal,
    readonly retryAfterSeconds?: number,
  ) {
    super(reason);
  }
}

/** 本文なしは GET、あれば JSON の POST。空の 204 は `{}` として解決する。 */
async function call<T>(
  path: string,
  body?: Record<string, unknown>,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const res = await fetch(
    `/api/second-factor${path}`,
    method === "GET"
      ? undefined
      : {
          method,
          ...(body !== undefined && {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        },
  );
  if (res.status === 204) return {} as T;
  if (res.ok) return (await res.json()) as T;
  const error = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
  const reason = typeof error === "string" && KNOWN.has(error) ? error : "unexpected";
  const retryAfter = Number(res.headers.get("retry-after"));
  throw new SecondFactorError(
    reason as SecondFactorRefusal,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  );
}

export const secondFactorApi = {
  status: (): Promise<SecondFactorStatus> => call<SecondFactorStatus>(""),
  /** 1 つ目の要素では、最初のコードで確定する前に秘密鍵と一緒に復旧用コードを返す。パスキーへ認証アプリを足すときは返さない。 */
  startEnrollment: (): Promise<{ secret: string; uri: string; recoveryCodes?: string[] }> =>
    call<{ secret: string; uri: string; recoveryCodes?: string[] }>("/totp/enrollment", {}),
  confirmEnrollment: (code: string): Promise<Record<string, never>> =>
    call<Record<string, never>>("/totp/enrollment/confirm", { code }),
  verifyTotp: (code: string): Promise<Record<string, never>> =>
    call<Record<string, never>>("/totp/verify", { code }),
  verifyRecoveryCode: (code: string): Promise<{ recoveryCodesRemaining: number }> =>
    call<{ recoveryCodesRemaining: number }>("/recovery-code/verify", { code }),
  /** 1 つ目の要素がパスキーのときは、復旧用コードも返す。 */
  startPasskeyRegistration: (): Promise<{
    options: PublicKeyCredentialCreationOptionsJSON;
    recoveryCodes?: string[];
  }> =>
    call<{ options: PublicKeyCredentialCreationOptionsJSON; recoveryCodes?: string[] }>(
      "/passkey/registration",
      {},
    ),
  confirmPasskeyRegistration: (
    response: RegistrationResponseJSON,
  ): Promise<Record<string, never>> =>
    call<Record<string, never>>("/passkey/registration/confirm", { response }),
  startPasskeyAuthentication: (): Promise<{ options: PublicKeyCredentialRequestOptionsJSON }> =>
    call<{ options: PublicKeyCredentialRequestOptionsJSON }>("/passkey/authentication", {}),
  verifyPasskey: (response: AuthenticationResponseJSON): Promise<Record<string, never>> =>
    call<Record<string, never>>("/passkey/authentication/verify", { response }),
  /** 変更には `recentlyVerified` が要る。 */
  methods: (): Promise<SecondFactorMethods> => call<SecondFactorMethods>("/methods"),
  /** パスキーが最後の方法なら `last_factor` で拒否される。 */
  deletePasskey: (id: string): Promise<Record<string, never>> =>
    call<Record<string, never>>(`/passkeys/${encodeURIComponent(id)}`, undefined, "DELETE"),
  /** 認証アプリが最後の方法なら `last_factor` で拒否される。 */
  deleteTotp: (): Promise<Record<string, never>> =>
    call<Record<string, never>>("/totp", undefined, "DELETE"),
  /** 今のセッション以外をすべて終える。直前の 2 段階目の確認は要らない。 */
  endOtherSessions: (): Promise<Record<string, never>> =>
    call<Record<string, never>>("/sessions/end-others", {}),
  /** 提示されたコードに切り替えるまでは何も変わらない。 */
  newRecoveryCodes: (): Promise<{ recoveryCodes: string[]; offer: string }> =>
    call<{ recoveryCodes: string[]; offer: string }>("/recovery-codes", {}),
  /** 同じ offer を再送しても何も変わらないので再試行できる。期限切れは `invalid_offer` で拒否される。 */
  confirmRecoveryCodes: (offer: string): Promise<Record<string, never>> =>
    call<Record<string, never>>("/recovery-codes/confirm", { offer }),
};

export type SecondFactorApi = typeof secondFactorApi;
