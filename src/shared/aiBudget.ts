export const SOURCE_CHAR_BUDGET = 20_000;
// 空行は文字数に数えないので、行数にも上限を付けて JSON の大きさを抑える。
export const MAX_LINES = 5_000;

const isHighSurrogate = (char: string | undefined) => {
  const code = char?.charCodeAt(0) ?? 0;
  return code >= 0xd800 && code <= 0xdbff;
};

/** 先頭から room 文字まで。サロゲートペアは割らない。 */
export function cutHead(text: string, room: number): string {
  const cut = text.slice(0, room);
  return isHighSurrogate(cut.at(-1)) ? cut.slice(0, -1) : cut;
}

/**
 * サーバーが根拠にする量に合わせて、送る行を先頭からの接頭辞に絞る(引用の行番号がずれない)。
 * 空白だけの行は数えず空文字にし、末尾の空白行は落とす。最初の本文の行が予算より大きいときだけ、その先頭を残す。
 */
export function fitLines(lines: readonly string[], budget: number = SOURCE_CHAR_BUDGET): string[] {
  const out: string[] = [];
  let used = 0;
  for (const line of lines.slice(0, MAX_LINES)) {
    if (line.trim() === "") {
      out.push("");
      continue;
    }
    if (used + line.length > budget) {
      if (used === 0) out.push(cutHead(line, budget));
      break;
    }
    used += line.length;
    out.push(line);
  }
  while (out.length > 0 && out.at(-1) === "") out.pop();
  return out;
}
