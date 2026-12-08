import { MARK_CLOSE, MARK_OPEN, type AnswerPart } from "./answer";
import type { AiCite, AiErrorKind, AiHandlers, askAi } from "./askAi";
import { AiError } from "./askAi";

export interface Turn {
  id: number;
  request: string;
  parts: AnswerPart[];
  cites: AiCite[];
  phase: "streaming" | "done" | "error";
  error?: AiErrorKind;
  created?: { id: string; title: string };
  inserted?: boolean;
  copied?: boolean;
  copyFailed?: boolean;
}

export type TurnOutcome =
  | { kind: "done" }
  | { kind: "stopped" }
  | { kind: "limit" }
  | { kind: "error"; error: AiErrorKind };

interface RunTurnArgs {
  ask: typeof askAi;
  input: Parameters<typeof askAi>[0];
  onSnapshot(snapshot: { parts: AnswerPart[]; cites: AiCite[] }): void;
  onRemaining(remaining: number): void;
  schedule?: (callback: () => void) => number;
  cancel?: (handle: number) => void;
}

// モデルの文章に印の文字が混ざると偽の引用番号になるので、受け取る時点で除く。
const FORGED_MARKS = new RegExp(`[${MARK_OPEN}${MARK_CLOSE}]`, "g");

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

/** 届いた分は 1 フレームに 1 回だけ画面へ渡す。終わるときは待たずに最後の分を渡す。 */
export async function runTurn(args: RunTurnArgs): Promise<TurnOutcome> {
  const schedule = args.schedule ?? requestAnimationFrame;
  const cancel = args.cancel ?? cancelAnimationFrame;
  const live = { parts: [] as AnswerPart[], cites: [] as AiCite[] };
  let frame: number | null = null;
  const flush = () => {
    if (frame !== null) cancel(frame);
    frame = null;
    args.onSnapshot({ parts: [...live.parts], cites: [...live.cites] });
  };
  const later = () => {
    frame ??= schedule(() => {
      frame = null;
      flush();
    });
  };
  const handlers: AiHandlers = {
    onText(received) {
      const text = received.replace(FORGED_MARKS, "");
      if (!text) return;
      const last = live.parts.at(-1);
      if (last && "text" in last) last.text += text;
      else live.parts.push({ text });
      later();
    },
    onCite(cite) {
      live.cites.push(cite);
      later();
    },
    onMark(ns) {
      live.parts.push({ ns });
      later();
    },
    onDone: args.onRemaining,
  };
  try {
    await args.ask(args.input, handlers);
    flush();
    return { kind: "done" };
  } catch (error) {
    flush();
    if (isAbort(error)) return { kind: "stopped" };
    if (error instanceof AiError && error.kind === "limit") return { kind: "limit" };
    return { kind: "error", error: error instanceof AiError ? error.kind : "failed" };
  }
}
