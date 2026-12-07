// 行頭または空白の直後の `#タグ` + 空白。タグ文字は文字(CJK 含む)・数字・`_`・`-`。
export const TAG_INPUT_PATTERN = /(?:^|\s)#([\p{L}\p{N}_-]+) $/u;

export function extractTagAtEnd(text: string): string | null {
  return TAG_INPUT_PATTERN.exec(text)?.[1] ?? null;
}
