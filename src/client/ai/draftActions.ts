import type { Editor } from "@tiptap/core";
import { appendLinkLine, insertAfterCursor } from "../editor/aiCitations";
import { draftBody, draftInfo, stripMarks } from "./answer";
import type { createDraftPage } from "./createDraftPage";
import { markdownToNodes } from "./markdownToDoc";

type ResolveLink = (title: string) => string | null;

/** 下書きの本文でページを作り、今のページの末尾からリンクする。リンクは作れたあとにだけ足す。 */
export async function createPageFromDraft(args: {
  create: typeof createDraftPage;
  noteId: string;
  draft: string;
  resolve: ResolveLink;
  editor: Editor | null;
}): Promise<{ id: string; title: string }> {
  const { title } = draftInfo(args.draft);
  const { id } = await args.create({
    noteId: args.noteId,
    title,
    nodes: markdownToNodes(draftBody(args.draft), args.resolve),
  });
  // 作成を待つ間にエディタが破棄されたら、リンク行は足さない。
  if (args.editor && !args.editor.isDestroyed) appendLinkLine(args.editor, title, id);
  return { id, title };
}

export function insertDraft(editor: Editor, draft: string, resolve: ResolveLink): void {
  insertAfterCursor(editor, markdownToNodes(stripMarks(draft), resolve));
}
