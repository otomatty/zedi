import type { Editor } from "@tiptap/core";
import { useContext, useRef, useState } from "hono/jsx/dom";
import { QueryClientContext } from "../lib/query";
import { composeText, splitAnswer, stripMarks } from "./answer";
import type { Turn } from "./aiTurn";
import { DraftWriteError, type createDraftPage } from "./createDraftPage";
import { createPageFromDraft, insertDraft } from "./draftActions";

const draftOf = (turn: Turn): string | null =>
  splitAnswer(composeText(turn.parts), turn.phase === "streaming").draft;

export interface DraftOps {
  created: { id: string; title: string } | null;
  creating: boolean;
  createFailed: boolean;
  partial: { id: string; turnId: number } | null;
  reset(): void;
  createPage(turn: Turn): Promise<void>;
  insert(turn: Turn): void;
  copy(turn: Turn): Promise<void>;
}

export function useDraftOps(args: {
  noteId: string;
  readOnly: boolean;
  resolve: (title: string) => string | null;
  patch: (id: number, changes: Partial<Turn>) => void;
  getEditorRef: { current: () => Editor | null };
  deps: { createDraftPage: typeof createDraftPage; copy: (text: string) => Promise<void> };
}): DraftOps {
  const { noteId, readOnly, resolve, patch, getEditorRef, deps } = args;
  const queryClient = useContext(QueryClientContext);
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const [creating, setCreating] = useState(false);
  // 再描画の前に続けて押されても 2 回作らないよう、状態とは別に持つ。
  const creatingRef = useRef(false);
  const [createFailed, setCreateFailed] = useState(false);
  const [partial, setPartial] = useState<{ id: string; turnId: number } | null>(null);

  const reset = () => {
    setCreated(null);
    setCreateFailed(false);
    setPartial(null);
  };

  const createPage = async (turn: Turn) => {
    const draft = draftOf(turn);
    if (draft === null || creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setCreateFailed(false);
    setPartial(null);
    try {
      const page = await createPageFromDraft({
        create: deps.createDraftPage,
        noteId,
        draft,
        resolve,
        editor: readOnly ? null : getEditorRef.current(),
      });
      patch(turn.id, { created: page });
      setCreated(page);
      void queryClient?.invalidateQueries({ queryKey: ["pages", noteId] });
      void queryClient?.invalidateQueries({ queryKey: ["connections"] });
    } catch (error) {
      if (error instanceof DraftWriteError) setPartial({ id: error.pageId, turnId: turn.id });
      else setCreateFailed(true);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const insert = (turn: Turn) => {
    const draft = draftOf(turn);
    const editor = getEditorRef.current();
    if (draft === null || !editor) return;
    insertDraft(editor, draft, resolve);
    patch(turn.id, { inserted: true });
  };

  const copy = async (turn: Turn) => {
    const draft = draftOf(turn);
    if (draft === null) return;
    try {
      await deps.copy(stripMarks(draft));
      patch(turn.id, { copied: true, copyFailed: false });
    } catch {
      patch(turn.id, { copied: false, copyFailed: true });
    }
  };

  return { created, creating, createFailed, partial, reset, createPage, insert, copy };
}
