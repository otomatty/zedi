import type { Editor } from "@tiptap/core";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "hono/jsx/dom";
import { connectedPageIds } from "../../shared/connectedPages";
import type { ConnectionsResponse } from "../../shared/types";
import { fetchAiUsage } from "../api";
import { editorLines, highlightLines, scrollToLine } from "../editor/aiCitations";
import { QueryClientContext } from "../lib/query";
import { router } from "../routing";
import { citedLines, composeText, splitAnswer, stripMarks, titleResolver } from "./answer";
import { askAi, type AiCite } from "./askAi";
import { runTurn, type Turn } from "./aiTurn";
import { createDraftPage, DraftWriteError } from "./createDraftPage";
import { createPageFromDraft, insertDraft } from "./draftActions";

export interface AiPanelDeps {
  ask: typeof askAi;
  fetchUsage: typeof fetchAiUsage;
  createDraftPage: typeof createDraftPage;
  navigate: (href: string) => void;
  copy: (text: string) => Promise<void>;
}

const defaultDeps: AiPanelDeps = {
  ask: askAi,
  fetchUsage: fetchAiUsage,
  createDraftPage,
  navigate: (href) => router.navigate(href),
  copy: (text) => navigator.clipboard.writeText(text),
};

export interface AiChatOptions {
  pageId: string;
  noteId: string;
  readOnly: boolean;
  online: boolean;
  connections: ConnectionsResponse | undefined;
  getEditor: () => Editor | null;
  onClose: () => void;
  deps?: Partial<AiPanelDeps>;
}

const REWRITE_SUFFIX = "(前とは別の書き方で)";
const REQUEST_MAX = 2_000;
const PHONE_QUERY = "(max-width: 760px)";
const DEFAULT_LIMIT = 30;

type Usage = { limit: number; remaining: number };

const draftOf = (turn: Turn): string | null =>
  splitAnswer(composeText(turn.parts), turn.phase === "streaming").draft;

export interface AiChat {
  turns: Turn[];
  usage: Usage | null;
  created: { id: string; title: string } | null;
  creating: boolean;
  createFailed: boolean;
  partial: { id: string; turnId: number } | null;
  restored: { text: string } | null;
  busy: boolean;
  limitReached: boolean;
  canAsk: boolean;
  connected: number;
  send(request: string, replaceId?: number): Promise<void>;
  stop(): void;
  rewrite(turn: Turn): void;
  createPage(turn: Turn): Promise<void>;
  insert(turn: Turn): void;
  copy(turn: Turn): Promise<void>;
  openCite(turn: Turn, cite: AiCite): void;
}

function useUsage(
  online: boolean,
  fetchUsage: AiPanelDeps["fetchUsage"],
): {
  usage: Usage | null;
  setUsage: (update: (now: Usage | null) => Usage) => void;
  refreshUsage: () => void;
} {
  const [usage, setUsage] = useState<Usage | null>(null);
  const refreshUsage = () => {
    fetchUsage()
      .then(setUsage)
      .catch(() => undefined);
  };
  useEffect(() => {
    if (!online) return;
    let current = true;
    fetchUsage()
      .then((fresh) => current && setUsage(fresh))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [online, fetchUsage]);
  return { usage, setUsage, refreshUsage };
}

export function useAiChat(options: AiChatOptions): AiChat {
  const { pageId, noteId, readOnly, online, connections, onClose } = options;
  const deps = { ...defaultDeps, ...options.deps };
  const queryClient = useContext(QueryClientContext);
  const [turns, setTurns] = useState<Turn[]>([]);
  const { usage, setUsage, refreshUsage } = useUsage(online, deps.fetchUsage);
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [createFailed, setCreateFailed] = useState(false);
  const [partial, setPartial] = useState<{ id: string; turnId: number } | null>(null);
  const [restored, setRestored] = useState<{ text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const getEditorRef = useRef(options.getEditor);
  useLayoutEffect(() => {
    getEditorRef.current = options.getEditor;
  });

  const busy = turns.some((turn) => turn.phase === "streaming");
  const limitReached = usage !== null && usage.remaining === 0;
  const canAsk = online && !limitReached && !busy;
  const connected = connections ? connectedPageIds(connections, pageId).length : 0;
  const resolve = titleResolver(connections);

  // 閉じるときは、続いている問い合わせを止め、エディタの強調を外す。
  useLayoutEffect(
    () => () => {
      abortRef.current?.abort();
      const editor = getEditorRef.current();
      if (editor) highlightLines(editor, []);
    },
    [],
  );

  const patch = (id: number, changes: Partial<Turn>) =>
    setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...changes } : turn)));

  const send = async (request: string, replaceId?: number) => {
    if (!online || limitReached || busy) return;
    const id = (seqRef.current += 1);
    const controller = new AbortController();
    abortRef.current = controller;
    setCreated(null);
    setCreateFailed(false);
    setPartial(null);
    setTurns((all) => [
      ...all.filter((turn) => turn.id !== replaceId),
      { id, request, parts: [], cites: [], phase: "streaming" },
    ]);
    const editor = getEditorRef.current();
    const outcome = await runTurn({
      ask: deps.ask,
      input: {
        pageId,
        request,
        lines: editor ? editorLines(editor) : [],
        signal: controller.signal,
      },
      onSnapshot: (snapshot) => {
        patch(id, snapshot);
        const current = getEditorRef.current();
        if (current) highlightLines(current, citedLines(snapshot.cites, pageId));
      },
      onRemaining: (remaining) =>
        setUsage((now) => ({ limit: now?.limit ?? DEFAULT_LIMIT, remaining })),
    });
    if (outcome.kind === "limit") {
      setTurns((all) => all.filter((turn) => turn.id !== id));
      setUsage((now) => ({ limit: now?.limit ?? DEFAULT_LIMIT, remaining: 0 }));
      setRestored({ text: request });
      return;
    }
    if (outcome.kind === "error") patch(id, { phase: "error", error: outcome.error });
    else patch(id, { phase: "done" });
    // 止めた分は数えられ、失敗した分は戻るので、残りを読み直す。
    if (outcome.kind !== "done") refreshUsage();
  };

  const rewrite = (turn: Turn) => {
    const base = turn.request.slice(0, REQUEST_MAX - REWRITE_SUFFIX.length);
    void send(`${base}${REWRITE_SUFFIX}`, turn.id);
  };

  const createPage = async (turn: Turn) => {
    const draft = draftOf(turn);
    if (draft === null || creating) return;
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
    await deps.copy(stripMarks(draft)).catch(() => undefined);
    patch(turn.id, { copied: true });
  };

  const openCite = (turn: Turn, cite: AiCite) => {
    if (cite.pageId !== null && cite.pageId !== pageId) {
      deps.navigate(`/notes/${encodeURIComponent(cite.pageId)}`);
      return;
    }
    const editor = getEditorRef.current();
    if (!editor) return;
    // スマホではパネルが本文を覆うので、閉じてから行を見せる。
    if (window.matchMedia?.(PHONE_QUERY).matches) onClose();
    highlightLines(editor, citedLines(turn.cites, pageId), cite.from);
    scrollToLine(editor, cite.from);
  };

  return {
    turns,
    usage,
    created,
    creating,
    createFailed,
    partial,
    restored,
    busy,
    limitReached,
    canAsk,
    connected,
    send,
    stop: () => {
      abortRef.current?.abort();
    },
    rewrite,
    createPage,
    insert,
    copy,
    openCite,
  };
}
