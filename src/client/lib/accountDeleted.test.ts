// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { markAccountDeleted, takeAccountDeletedNotice } from "./accountDeleted";

afterEach(() => sessionStorage.clear());

describe("the account-deleted notice", () => {
  it("is shown once after a deletion and not again", () => {
    expect(takeAccountDeletedNotice()).toBe(false);
    markAccountDeleted();
    expect(takeAccountDeletedNotice()).toBe(true);
    expect(takeAccountDeletedNotice()).toBe(false);
  });
});
