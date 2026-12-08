import type { BetaRawMessageStreamEvent } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { describe, expect, it } from "vitest";
import { translateStream, type AiEvent } from "./aiStream";
import type { SourceDoc } from "./aiSources";

const docs: SourceDoc[] = [
  { pageId: "now", title: "今のページ", blocks: ["a", "b", "c"], lineIndex: [0, 2, 5] },
  { pageId: "other", title: "別ページ", blocks: ["d", "e"], lineIndex: [0, 1] },
];

const start = (index: number) =>
  ({ type: "content_block_start", index, content_block: { type: "text", text: "" } }) as never;
const text = (index: number, value: string) =>
  ({ type: "content_block_delta", index, delta: { type: "text_delta", text: value } }) as never;
const cite = (document_index: number, start_block_index: number, end_block_index: number) =>
  ({
    type: "content_block_delta",
    index: 0,
    delta: {
      type: "citations_delta",
      citation: {
        type: "content_block_location",
        document_index,
        start_block_index,
        end_block_index,
      },
    },
  }) as never;
const stop = (index: number) => ({ type: "content_block_stop", index }) as never;
const end = (stop_reason: string) =>
  ({ type: "message_delta", delta: { stop_reason }, usage: {} }) as never;

async function run(events: BetaRawMessageStreamEvent[]) {
  const out: AiEvent[] = [];
  const result = await translateStream(
    (async function* () {
      yield* events;
    })(),
    docs,
    (event) => void out.push(event),
  );
  return { out, result };
}

describe("translateStream", () => {
  it("text_delta をそのまま text で流す", async () => {
    const { out, result } = await run([
      start(0),
      text(0, "こん"),
      text(0, "にちは"),
      stop(0),
      end("end_turn"),
    ]);
    expect(out).toEqual([
      { event: "text", data: { text: "こん" } },
      { event: "text", data: { text: "にちは" } },
    ]);
    expect(result).toEqual({ refused: false });
  });

  it("引用を行番号に直し、初出順に 1 から番号を振る。ブロックの終わりに mark を送る", async () => {
    const { out } = await run([
      start(0),
      text(0, "A"),
      cite(0, 1, 3),
      stop(0),
      start(1),
      text(1, "B"),
      cite(1, 0, 1),
      cite(0, 1, 3),
      stop(1),
      end("end_turn"),
    ]);
    expect(out).toEqual([
      { event: "text", data: { text: "A" } },
      { event: "cite", data: { n: 1, pageId: "now", title: "今のページ", from: 2, to: 6 } },
      { event: "mark", data: { ns: [1] } },
      { event: "text", data: { text: "B" } },
      { event: "cite", data: { n: 2, pageId: "other", title: "別ページ", from: 0, to: 1 } },
      { event: "mark", data: { ns: [2, 1] } },
    ]);
  });

  it("同じブロックで同じ引用が重なっても mark には 1 回だけ入れる", async () => {
    const { out } = await run([start(0), text(0, "A"), cite(0, 0, 1), cite(0, 0, 1), stop(0)]);
    expect(out.at(-1)).toEqual({ event: "mark", data: { ns: [1] } });
    expect(out.filter((e) => e.event === "cite")).toHaveLength(1);
  });

  it("引用のないブロックでは mark を送らず、前のブロックの引用を持ち越さない", async () => {
    const { out } = await run([
      start(0),
      text(0, "A"),
      cite(0, 0, 1),
      stop(0),
      start(1),
      text(1, "B"),
      stop(1),
    ]);
    expect(out.filter((e) => e.event === "mark")).toHaveLength(1);
  });

  it("範囲外の文書や、行番号の対応がない引用は無視する", async () => {
    const { out } = await run([start(0), cite(5, 0, 1), cite(0, 0, 9), cite(0, 3, 4), stop(0)]);
    expect(out).toEqual([]);
  });

  it("content_block_location 以外の引用は無視する", async () => {
    const other = {
      type: "content_block_delta",
      index: 0,
      delta: { type: "citations_delta", citation: { type: "char_location" } },
    } as never;
    expect((await run([start(0), other, stop(0)])).out).toEqual([]);
  });

  it("stop_reason が refusal なら refused", async () => {
    expect((await run([start(0), text(0, "x"), end("refusal")])).result).toEqual({ refused: true });
  });

  it("思考ブロックなど text 以外は流さない", async () => {
    const thinking = {
      type: "content_block_delta",
      index: 0,
      delta: { type: "thinking_delta", thinking: "..." },
    } as never;
    expect((await run([thinking])).out).toEqual([]);
  });
});
