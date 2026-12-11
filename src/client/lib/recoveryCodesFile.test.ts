import { expect, it } from "vitest";
import { createRecoveryCodesFile } from "./recoveryCodesFile";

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

it.each([0, 23])("uses the same local calendar date at %i:30", (hour) => {
  const now = new Date(2026, 0, 5, hour, 30);
  const { name, text } = createRecoveryCodesFile(["ABCD-EFGH-IJKL-0001"], now);
  expect(name).toBe("zedi-recovery-codes-2026-01-05.txt");
  expect(text).toContain("発行日: 2026-01-05\n");
});
