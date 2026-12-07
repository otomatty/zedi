import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { LONG_PAGE_BLOCKS } from "../../shared/import/splitDocument";
import { createTrailingDebounce } from "./caretScheduling";

export function countTextblocks(doc: PMNode): number {
  let count = 0;
  doc.descendants((node) => {
    if (!node.isTextblock) return true;
    count += 1;
    return false;
  });
  return count;
}

export const isLongPage = (textblocks: number): boolean => textblocks > LONG_PAGE_BLOCKS;

// 編集が止まったら再通知する(長文で毎キー全数えしないため)。
export function watchPageSize(
  editor: Editor,
  onChange: (textblocks: number) => void,
  waitMs = 1000,
): () => void {
  const report = () => onChange(countTextblocks(editor.state.doc));
  const recount = createTrailingDebounce(report, waitMs);
  const onUpdate = () => recount.schedule();
  editor.on("update", onUpdate);
  report();
  return () => {
    editor.off("update", onUpdate);
    recount.cancel();
  };
}
