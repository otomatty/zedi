import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/browser";

export type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
};

export interface WebAuthnClient {
  supported(): boolean;
  register(options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON>;
  authenticate(options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON>;
}

/** IP アドレスは WebAuthn の RP にできないため使えない（localhost は可）。 */
export function passkeysUsableOn(hostname: string): boolean {
  return !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) && !hostname.startsWith("[");
}

export const browserWebAuthn: WebAuthnClient = {
  supported: () => browserSupportsWebAuthn() && passkeysUsableOn(location.hostname),
  register: (optionsJSON) => startRegistration({ optionsJSON }),
  authenticate: (optionsJSON) => startAuthentication({ optionsJSON }),
};

export type PasskeyFailure = "cancelled" | "alreadyRegistered" | "failed";

/** 取り消しと時間切れはブラウザが区別しないため、同じ扱いにする。 */
export function passkeyFailure(error: unknown): PasskeyFailure {
  if (!(error instanceof Error)) return "failed";
  const code = (error as { code?: unknown }).code;
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "alreadyRegistered";
  if (code === "ERROR_CEREMONY_ABORTED") return "cancelled";
  return error.name === "NotAllowedError" || error.name === "AbortError" ? "cancelled" : "failed";
}
