import { describe, expect, it, vi } from "vitest";
import { runTurn } from "./aiTurn";
import { AiError, type AiHandlers } from "./askAi";

type Script = (handlers: AiHandlers, signal: AbortSignal) => Promise<void> | void;

function run(script: Script, signal = new AbortController().signal) {
  const snapshots: { parts: unknown[]; cites: unknown[] }[] = [];
  const remaining: number[] = [];
  const frames: (() => void)[] = [];
  const promise = runTurn({
    ask: async (input, handlers) => script(handlers, input.signal),
    input: { pageId: "p", request: "r", lines: [], signal },
    onSnapshot: (snapshot) => snapshots.push(snapshot),
    onRemaining: (n) => remaining.push(n),
    schedule: (callback) => {
      frames.push(callback);
      return frames.length;
    },
    cancel: vi.fn(),
  });
  return { promise, snapshots, remaining, frames };
}

describe("runTurn", () => {
  it("続くテキストは 1 つにまとめ、印は位置を保ち、引用は集める", async () => {
    const { promise, snapshots } = run((h) => {
      h.onText("あ");
      h.onText("い");
      h.onCite({ n: 1, pageId: "p", title: "T", from: 0, to: 1 });
      h.onMark([1]);
      h.onText("う");
      h.onDone(5);
    });
    expect(await promise).toEqual({ kind: "done" });
    expect(snapshots.at(-1)).toEqual({
      parts: [{ text: "あい" }, { ns: [1] }, { text: "う" }],
      cites: [{ n: 1, pageId: "p", title: "T", from: 0, to: 1 }],
    });
  });

  it("文章に混ざった印の文字は取り除き、偽の引用番号にしない", async () => {
    const { promise, snapshots } = run((h) => {
      h.onText("あ\uE000" + "9\uE001い");
      h.onText("\uE000");
      h.onText("う\uE001");
    });
    await promise;
    expect(snapshots.at(-1)?.parts).toEqual([{ text: "あ9いう" }]);
  });

  it("描画はまとめて 1 フレームに 1 回。終わるときは待たずに最後の分を渡す", async () => {
    const { promise, snapshots, frames } = run((h) => {
      h.onText("a");
      h.onText("b");
      h.onText("c");
    });
    expect(frames).toHaveLength(1);
    expect(snapshots).toHaveLength(0);
    await promise;
    expect(snapshots).toHaveLength(1);
    frames[0]?.();
    expect(snapshots).toHaveLength(2);
  });

  it("done の残り回数を渡す", async () => {
    const { promise, remaining } = run((h) => h.onDone(7));
    await promise;
    expect(remaining).toEqual([7]);
  });

  it("止めたときは stopped(そこまでの内容は渡す)", async () => {
    const controller = new AbortController();
    const { promise, snapshots } = run(
      (h) =>
        new Promise<void>((_resolve, reject) => {
          h.onText("途中");
          controller.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
          controller.abort();
        }),
      controller.signal,
    );
    expect(await promise).toEqual({ kind: "stopped" });
    expect(snapshots.at(-1)?.parts).toEqual([{ text: "途中" }]);
  });

  it("上限は limit、それ以外の AiError は種類を保ち、想定外の失敗は failed", async () => {
    expect(await run(() => Promise.reject(new AiError("limit"))).promise).toEqual({
      kind: "limit",
    });
    expect(await run(() => Promise.reject(new AiError("refused"))).promise).toEqual({
      kind: "error",
      error: "refused",
    });
    expect(await run(() => Promise.reject(new Error("boom"))).promise).toEqual({
      kind: "error",
      error: "failed",
    });
  });
});
