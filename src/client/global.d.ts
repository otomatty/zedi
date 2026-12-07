import type { Editor } from "@tiptap/core";
import type * as Y from "yjs";

declare global {
  interface Window {
    // scripts/measure.mjs 用の計測ハンドル。
    __zediApp?: { editor?: Editor; doc?: Y.Doc; aiDone?: boolean; aiTokens?: number };
  }
}
