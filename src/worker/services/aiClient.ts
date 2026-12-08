import type {
  BetaMessageStreamParams,
  BetaRawMessageStreamEvent,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";

export interface AiStream extends AsyncIterable<BetaRawMessageStreamEvent> {
  abort(): void;
}

export interface AiClient {
  stream(params: BetaMessageStreamParams): AiStream;
}

/** テストは偽物を渡してネットワークに出ない。 */
export type AiClientFactory = (apiKey: string) => AiClient;

/**
 * SDK は大きいので、AI を使うときまで読み込まない。ほかの API の起動と、workerd の統合テストの
 * モジュール読み込みを重くしないため(全ファイルが同じ Worker を読む)。
 */
export const createAnthropicClient: AiClientFactory = (apiKey) => ({
  stream(params) {
    let inner: AiStream | null = null;
    let stopped = false;
    const ready = import("@anthropic-ai/sdk").then(({ default: Anthropic }) => {
      const stream = new Anthropic({ apiKey }).beta.messages.stream(params);
      inner = stream;
      if (stopped) stream.abort();
      return stream;
    });
    return {
      abort() {
        stopped = true;
        inner?.abort();
      },
      async *[Symbol.asyncIterator]() {
        yield* await ready;
      },
    };
  },
});
