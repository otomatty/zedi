import { createFrameBatcher } from "../lib/frameBatcher";
import { createBlockSplitter } from "./blockSplitter";
import { renderMarkdown } from "./renderMarkdown";

/** 確定ブロックは一度だけ描画して固定し、未確定の末尾ブロックだけを毎フレーム描き直す。 */
export function createMarkdownStream(
  container: HTMLElement,
  schedule: (callback: () => void) => number = requestAnimationFrame,
  cancel: (handle: number) => void = cancelAnimationFrame,
): { append(text: string): void; finish(): void } {
  const doc = container.ownerDocument;
  const splitter = createBlockSplitter();
  const live = doc.createElement("div");
  live.className = "md-block md-live";
  container.append(live);

  const freeze = (block: string) => {
    const el = doc.createElement("div");
    el.className = "md-block";
    el.append(renderMarkdown(block, doc));
    container.insertBefore(el, live);
  };
  const batcher = createFrameBatcher(
    (chunk) => {
      splitter.push(chunk).forEach(freeze);
      live.replaceChildren(renderMarkdown(splitter.tail(), doc));
    },
    schedule,
    cancel,
  );

  return {
    append: (text) => batcher.push(text),
    finish() {
      batcher.flushNow();
      batcher.dispose();
      splitter.finish().forEach(freeze);
      live.remove();
    },
  };
}

/** 比較用の基準実装: 毎フレーム全文を解析・描画し直す。 */
export function createNaiveMarkdownStream(
  container: HTMLElement,
  schedule: (callback: () => void) => number = requestAnimationFrame,
  cancel: (handle: number) => void = cancelAnimationFrame,
): { append(text: string): void; finish(): void } {
  let text = "";
  const batcher = createFrameBatcher(
    (chunk) => {
      text += chunk;
      container.replaceChildren(renderMarkdown(text, container.ownerDocument));
    },
    schedule,
    cancel,
  );
  return {
    append: (chunk) => batcher.push(chunk),
    finish() {
      batcher.flushNow();
      batcher.dispose();
    },
  };
}
