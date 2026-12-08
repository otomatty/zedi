import { expect, it } from "vitest";
import { msUntilJstMidnight } from "./jstMidnight";

it("次の日本時間 0 時までのミリ秒。ちょうど 0 時なら 1 日", () => {
  const jstMidnight = Date.UTC(2026, 0, 1, 15, 0, 0);
  expect(msUntilJstMidnight(jstMidnight)).toBe(86_400_000);
  expect(msUntilJstMidnight(jstMidnight - 1_000)).toBe(1_000);
  expect(msUntilJstMidnight(Date.UTC(2026, 0, 1, 0, 0, 0))).toBe(15 * 3_600_000);
});
