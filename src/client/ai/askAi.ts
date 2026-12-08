import { createSseParser } from "../lib/sseParser";

export type AiErrorKind = "limit" | "unavailable" | "failed" | "refused" | "tooLarge";

export class AiError extends Error {
  constructor(readonly kind: AiErrorKind) {
    super(kind);
  }
}

export interface AiCite {
  n: number;
  pageId: string | null;
  title: string;
  from: number;
  to: number;
}

export interface AiHandlers {
  onText(text: string): void;
  onCite(cite: AiCite): void;
  onMark(ns: number[]): void;
  onDone(remaining: number): void;
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export async function askAi(
  input: {
    pageId: string;
    request: string;
    lines: string[];
    previous?: { request: string; answer: string };
    signal: AbortSignal;
  },
  handlers: AiHandlers,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(`/api/pages/${encodeURIComponent(input.pageId)}/ai`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        request: input.request,
        lines: input.lines,
        ...(input.previous ? { previous: input.previous } : {}),
      }),
      signal: input.signal,
    });
  } catch (error) {
    throw isAbort(error) ? error : new AiError("failed");
  }
  if (res.status === 429) throw new AiError("limit");
  if (res.status === 503) throw new AiError("unavailable");
  if (res.status === 413) throw new AiError("tooLarge");
  if (!res.ok || !res.body) throw new AiError("failed");

  let finished = false;
  let failure: AiError | null = null;
  const parser = createSseParser(({ event, data }) => {
    const payload = JSON.parse(data) as Record<string, unknown>;
    if (event === "text") handlers.onText(payload.text as string);
    else if (event === "cite") handlers.onCite(payload as unknown as AiCite);
    else if (event === "mark") handlers.onMark(payload.ns as number[]);
    else if (event === "done") {
      finished = true;
      handlers.onDone(payload.remaining as number);
    } else if (event === "error") {
      finished = true;
      failure = new AiError(payload.code === "refused" ? "refused" : "failed");
    }
  });
  try {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.feed(value);
    }
  } catch (error) {
    throw isAbort(error) ? error : new AiError("failed");
  }
  if (failure) throw failure;
  if (!finished) throw new AiError("failed");
}
