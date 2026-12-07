import { describe, it, expect } from "vitest";
import { CURRENT_YEAR } from "./currentYear";

describe("CURRENT_YEAR", () => {
  it("is the current calendar year", () => {
    expect(CURRENT_YEAR).toBe(new Date().getFullYear());
  });
});
