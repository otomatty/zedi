import { expect, it } from "vitest";
import { hasLowRecoveryCodes } from "./lowRecoveryCodes";

it.each([
  [0, true],
  [3, true],
  [4, false],
  [10, false],
])("reports whether %i recovery codes is low", (remaining, low) => {
  expect(hasLowRecoveryCodes(remaining)).toBe(low);
});
