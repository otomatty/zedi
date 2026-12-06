import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { issueToken, verifyToken } from "./token";

const secret = "a".repeat(32);
const now = 1_800_000_000;
const expires = now + 30 * 24 * 60 * 60;
const expectedPass = `${expires}.${createHmac("sha256", secret)
  .update(`zedi-staging-gate:v1:${expires}`)
  .digest("base64url")}`;

// Check the wire format against an independently computed HMAC.
// 別途計算した HMAC で通行証の形式を確認する。
describe("staging gate tokens", () => {
  it("uses the versioned HMAC message and a 30-day UNIX expiry", async () => {
    expect(expires).toBe(1_802_592_000);
    expect(await issueToken(secret, now + 0.5)).toBe(expectedPass);
    expect(await verifyToken(expectedPass, secret, now)).toBe(true);
  });

  it.each([expectedPass + "\n", expectedPass + "=", expectedPass.slice(0, -1) + "1"])(
    "rejects noncanonical encodings of a valid token",
    async (alternate) => {
      expect(await verifyToken(alternate, secret, now)).toBe(false);
    },
  );

  it.each(["", "Infinity", "1802592000.5", "01802592000", "1802592000\n"])(
    "rejects an invalid expiry or token format",
    async (expiry) => {
      expect(
        await verifyToken(expiry + ".AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", secret, now),
      ).toBe(false);
    },
  );
});
