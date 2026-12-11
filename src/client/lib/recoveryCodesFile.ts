export function createRecoveryCodesFile(
  codes: readonly string[],
  now: Date,
): { name: string; text: string } {
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const date = `${year}-${month}-${day}`;

  return {
    name: `zedi-recovery-codes-${date}.txt`,
    text: `Zedi の復旧用コード
発行日: ${date}

確認方法(パスキーや認証アプリ)をすべて使えなくなったときに使います。
1 つにつき 1 回だけ使えます。
コードを作り直すと、このファイルのコードは使えなくなります。

${codes.join("\n")}
`,
  };
}
