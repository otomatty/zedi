import type { BetaRawMessageStreamEvent } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { SourceDoc } from "./aiSources";

export type AiEvent =
  | { event: "text"; data: { text: string } }
  | {
      event: "cite";
      data: { n: number; pageId: string | null; title: string; from: number; to: number };
    }
  | { event: "mark"; data: { ns: number[] } }
  | { event: "done"; data: { remaining: number } }
  | { event: "error"; data: { code: "failed" | "refused" } };

/** 引用の番号は同じ(文書, 範囲)なら同じ。from/to は元の行番号(to は含まない)。 */
export async function translateStream(
  events: AsyncIterable<BetaRawMessageStreamEvent>,
  docs: readonly SourceDoc[],
  emit: (event: AiEvent) => void | Promise<void>,
): Promise<{ refused: boolean }> {
  const numbers = new Map<string, number>();
  let block: number[] = [];
  let refused = false;

  for await (const event of events) {
    if (event.type === "content_block_start") {
      block = [];
    } else if (event.type === "content_block_delta") {
      const { delta } = event;
      if (delta.type === "text_delta") {
        await emit({ event: "text", data: { text: delta.text } });
      } else if (
        delta.type === "citations_delta" &&
        delta.citation.type === "content_block_location"
      ) {
        const { document_index, start_block_index, end_block_index } = delta.citation;
        const doc = docs[document_index];
        const from = doc?.lineIndex[start_block_index];
        const last = doc?.lineIndex[end_block_index - 1];
        if (!doc || from === undefined || last === undefined) continue;
        const key = `${document_index}:${start_block_index}:${end_block_index}`;
        let n = numbers.get(key);
        if (n === undefined) {
          n = numbers.size + 1;
          numbers.set(key, n);
          await emit({
            event: "cite",
            data: { n, pageId: doc.pageId, title: doc.title, from, to: last + 1 },
          });
        }
        if (!block.includes(n)) block.push(n);
      }
    } else if (event.type === "content_block_stop") {
      if (block.length > 0) await emit({ event: "mark", data: { ns: block } });
      block = [];
    } else if (event.type === "message_delta") {
      refused = event.delta.stop_reason === "refusal";
    }
  }
  return { refused };
}
