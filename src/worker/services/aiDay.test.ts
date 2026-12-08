import { describe, expect, it } from "vitest";
import { jstDay } from "./aiDay";

describe("jstDay", () => {
  it("日本時間の 0:00 の直前までは前日、ちょうどで翌日になる", () => {
    expect(jstDay(Date.parse("2026-03-10T14:59:59.999Z"))).toBe("2026-03-10");
    expect(jstDay(Date.parse("2026-03-10T15:00:00.000Z"))).toBe("2026-03-11");
  });

  it("月と年をまたぐ", () => {
    expect(jstDay(Date.parse("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
    expect(jstDay(Date.parse("2026-12-31T14:59:59Z"))).toBe("2026-12-31");
  });
});
