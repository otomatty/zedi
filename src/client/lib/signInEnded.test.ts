// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { markSignInEnded, takeSignInEndedNotice } from "./signInEnded";

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the sign-in-ended notice", () => {
  it("is shown once after the sign-in ended and not again", () => {
    expect(takeSignInEndedNotice()).toBe(false);
    markSignInEnded();
    expect(takeSignInEndedNotice()).toBe(true);
    expect(takeSignInEndedNotice()).toBe(false);
  });

  it("does not fail where the storage cannot be used", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("sessionStorage", { setItem: blocked, getItem: blocked, removeItem: blocked });
    expect(() => markSignInEnded()).not.toThrow();
    expect(takeSignInEndedNotice()).toBe(false);
  });
});
