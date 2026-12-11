import { afterEach, expect, it, vi } from "vitest";
import { createRecoveryCodesFile } from "./recoveryCodesFile";

afterEach(() => vi.unstubAllEnvs());

it("formats the file name and the full text with the codes in order", () => {
  const codes = [
    "ABCD-EFGH-IJKL-0002",
    "ABCD-EFGH-IJKL-0001",
    "ABCD-EFGH-IJKL-0003",
    "ABCD-EFGH-IJKL-0004",
    "ABCD-EFGH-IJKL-0005",
    "ABCD-EFGH-IJKL-0006",
    "ABCD-EFGH-IJKL-0007",
    "ABCD-EFGH-IJKL-0008",
    "ABCD-EFGH-IJKL-0009",
    "ABCD-EFGH-IJKL-0010",
  ];

  expect(createRecoveryCodesFile(codes, new Date(2026, 0, 5, 12))).toEqual({
    name: "zedi-recovery-codes-2026-01-05.txt",
    text: `Zedi の復旧用コード
発行日: 2026-01-05

確認方法(パスキーや認証アプリ)をすべて使えなくなったときに使います。
1 つにつき 1 回だけ使えます。
コードを作り直すと、このファイルのコードは使えなくなります。

${codes.join("\n")}
`,
  });
});

it.each([
  ["Asia/Tokyo", "2026-01-04T15:30:00Z"],
  ["America/Los_Angeles", "2026-01-06T07:30:00Z"],
])("uses the local calendar date in %s across a UTC day boundary", (tz, instant) => {
  vi.stubEnv("TZ", tz);
  const { name, text } = createRecoveryCodesFile(["ABCD-EFGH-IJKL-0001"], new Date(instant));
  expect(name).toBe("zedi-recovery-codes-2026-01-05.txt");
  expect(text).toContain("発行日: 2026-01-05\n");
});
