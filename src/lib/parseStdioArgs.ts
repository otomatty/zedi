/** スペース区切りに加え、二重引用・単一引用で囲まれたトークンを扱う(Issue #463)。 */

export function parseStdioArgsLine(args: string): string[] {
  const trimmed = args.trim();
  if (!trimmed) return [];

  const tokens = trimmed.match(/(?:[^\s"']+|"(?:[^"\\]|\\.)*"|'[^']*')+/g);
  if (!tokens) return [];

  return tokens.map((t) => {
    if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
      return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) {
      return t.slice(1, -1);
    }
    return t;
  });
}
