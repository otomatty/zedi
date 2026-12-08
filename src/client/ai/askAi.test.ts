import { describe, expect, it, vi } from "vitest";
import { AiError, askAi, type AiHandlers } from "./askAi";

const sse = (...events: [string, unknown][]) =>
  events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

const handlers = () => ({
  onText: vi.fn<AiHandlers["onText"]>(),
  onCite: vi.fn<AiHandlers["onCite"]>(),
  onMark: vi.fn<AiHandlers["onMark"]>(),
  onDone: vi.fn<AiHandlers["onDone"]>(),
});

const call = (fetchImpl: typeof fetch, h: AiHandlers, signal = new AbortController().signal) =>
  askAi({ pageId: "p/1", request: "要約", lines: ["a", "b"], signal }, h, fetchImpl);

describe("askAi", () => {
  it("ページの AI の窓口へ依頼と行を POST する", async () => {
    const fetchImpl = vi.fn(async () => new Response(streamOf(sse(["done", { remaining: 3 }]))));
    const signal = new AbortController().signal;
    await call(fetchImpl as never, handlers(), signal);
    expect(fetchImpl).toHaveBeenCalledWith("/api/pages/p%2F1/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ request: "要約", lines: ["a", "b"] }),
      signal,
    });
  });

  it("前のターンがあれば、本文に previous として付ける", async () => {
    const fetchImpl = vi.fn(async () => new Response(streamOf(sse(["done", { remaining: 3 }]))));
    const previous = { request: "前", answer: "答え" };
    await askAi(
      { pageId: "p", request: "続き", lines: [], previous, signal: new AbortController().signal },
      handlers(),
      fetchImpl as never,
    );
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(init.body as string)).toEqual({ request: "続き", lines: [], previous });
  });

  it("イベントを種類ごとのハンドラーに渡す。チャンクの切れ目をまたいでもよい", async () => {
    const body = sse(
      ["text", { text: "答え" }],
      ["cite", { n: 1, pageId: "p", title: "T", from: 0, to: 2 }],
      ["mark", { ns: [1] }],
      ["done", { remaining: 27 }],
    );
    const h = handlers();
    const fetchImpl = async () => new Response(streamOf(body.slice(0, 17), body.slice(17)));
    await call(fetchImpl as never, h);
    expect(h.onText).toHaveBeenCalledWith("答え");
    expect(h.onCite).toHaveBeenCalledWith({ n: 1, pageId: "p", title: "T", from: 0, to: 2 });
    expect(h.onMark).toHaveBeenCalledWith([1]);
    expect(h.onDone).toHaveBeenCalledWith(27);
  });

  it.each([
    [429, "limit"],
    [503, "unavailable"],
    [413, "tooLarge"],
    [404, "failed"],
    [500, "failed"],
  ])("HTTP %i は %s", async (status, kind) => {
    const fetchImpl = async () => new Response("{}", { status });
    await expect(call(fetchImpl as never, handlers())).rejects.toMatchObject({ kind });
  });

  it("error イベントは failed / refused", async () => {
    for (const code of ["failed", "refused"]) {
      const fetchImpl = async () => new Response(streamOf(sse(["error", { code }])));
      await expect(call(fetchImpl as never, handlers())).rejects.toMatchObject({ kind: code });
    }
  });

  it("done も error もないまま途切れたら failed", async () => {
    const fetchImpl = async () => new Response(streamOf(sse(["text", { text: "途中" }])));
    await expect(call(fetchImpl as never, handlers())).rejects.toBeInstanceOf(AiError);
  });

  it("通信できなければ failed。止めたときは AbortError のまま渡す", async () => {
    await expect(
      call((async () => Promise.reject(new TypeError("offline"))) as never, handlers()),
    ).rejects.toMatchObject({ kind: "failed" });
    const abort = new DOMException("aborted", "AbortError");
    await expect(call((async () => Promise.reject(abort)) as never, handlers())).rejects.toBe(
      abort,
    );
  });
});
