export const SOURCE_CHAR_BUDGET = 20_000;

export interface SourceDoc {
  pageId: string | null;
  title: string;
  /** API に渡す行。空行は含めない。 */
  blocks: string[];
  /** blocks[i] が元の何行目か。引用を今のページの行番号に戻すために持つ。 */
  lineIndex: number[];
}

export function toBlocks(lines: readonly string[]): Pick<SourceDoc, "blocks" | "lineIndex"> {
  const blocks: string[] = [];
  const lineIndex: number[] = [];
  lines.forEach((line, index) => {
    if (line.trim() === "") return;
    blocks.push(line);
    lineIndex.push(index);
  });
  return { blocks, lineIndex };
}

function take(doc: SourceDoc, room: number): { doc: SourceDoc; used: number } {
  let used = 0;
  let count = 0;
  for (const block of doc.blocks) {
    if (used + block.length > room) break;
    used += block.length;
    count += 1;
  }
  return {
    doc: { ...doc, blocks: doc.blocks.slice(0, count), lineIndex: doc.lineIndex.slice(0, count) },
    used,
  };
}

export function fitSources(
  current: SourceDoc,
  connected: readonly SourceDoc[],
  budget: number = SOURCE_CHAR_BUDGET,
): SourceDoc[] {
  const fitted: SourceDoc[] = [];
  let room = budget;
  for (const doc of [current, ...connected]) {
    const { doc: kept, used } = take(doc, room);
    room -= used;
    if (kept.blocks.length > 0) fitted.push(kept);
  }
  return fitted;
}
