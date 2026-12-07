import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";

/** 用途ごとに認証の秘密から鍵を導く(HKDF-SHA256)。ほかの用途の箱は開けない。 */

const encoder = new TextEncoder();

export type SealPurpose = "totp-secret" | "recovery-code-offer";

async function purposeKey(authSecret: string, purpose: SealPurpose): Promise<string> {
  const base = await crypto.subtle.importKey("raw", encoder.encode(authSecret), "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("zedi:second-factor"),
      info: encoder.encode(`zedi:${purpose}:v1`),
    },
    base,
    256,
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sealSecret(
  authSecret: string,
  plaintext: string,
  purpose: SealPurpose = "totp-secret",
): Promise<string> {
  return symmetricEncrypt({ key: await purposeKey(authSecret, purpose), data: plaintext });
}

export async function openSecret(
  authSecret: string,
  sealed: string,
  purpose: SealPurpose = "totp-secret",
): Promise<string | null> {
  try {
    return await symmetricDecrypt({ key: await purposeKey(authSecret, purpose), data: sealed });
  } catch {
    return null;
  }
}
