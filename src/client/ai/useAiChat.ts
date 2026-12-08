import type { Editor } from "@tiptap/core";
import { useEffect, useLayoutEffect, useRef, useState } from "hono/jsx/dom";
import { fitLines } from "../../shared/aiBudget";
import { connectedPageIds } from "../../shared/connectedPages";
import type { ConnectionsResponse } from "../../shared/types";
import { fetchAiUsage } from "../api";
import { editorLines, highlightLines, scrollToLine } from "../editor/aiCitations";
import { router } from "../routing";
import { citedLines, previousTurn, titleResolver } from "./answer";
import { msUntilJstMidnight } from "./jstMidnight";
import { askAi, type AiCite } from "./askAi";
import { runTurn, type Turn } from "./aiTurn";
import { createDraftPage } from "./createDraftPage";
import { useDraftOps } from "./useDraftOps";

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
const USAGE_RETRY_MS = 60_000;

type Usage = { limit: number; remaining: number };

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
  // 残りが 0 のまま日本時間の 0 時をまたいだら、回数を取り直す。
  useEffect(() => {
    if (usage?.remaining !== 0) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 取り直しに失敗して残り 0 のままなら、間を置いてもう一度取りにいく。
    const schedule = (ms: number) => {
      timer = setTimeout(() => {
        fetchUsage()
          .then(setUsage)
          .catch(() => active && schedule(USAGE_RETRY_MS));
      }, ms);
    };
    schedule(msUntilJstMidnight(Date.now()) + 1_000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [usage, fetchUsage]);
  return { usage, setUsage, refreshUsage };
}

export function useAiChat(options: AiChatOptions): AiChat {
  const { pageId, noteId, readOnly, online, connections, onClose } = options;
  const deps = { ...defaultDeps, ...options.deps };
  const [turns, setTurns] = useState<Turn[]>([]);
  const { usage, setUsage, refreshUsage } = useUsage(online, deps.fetchUsage);
  const [restored, setRestored] = useState<{ text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const unmountedRef = useRef(false);
  // 引用を押して付けた強調は、パネルを閉じても残す。
  const citeShownRef = useRef(false);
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
      unmountedRef.current = true;
      abortRef.current?.abort();
      const editor = getEditorRef.current();
      if (editor && !citeShownRef.current) highlightLines(editor, []);
    },
    [],
  );

  const patch = (id: number, changes: Partial<Turn>) =>
    setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...changes } : turn)));
  const drafts = useDraftOps({ noteId, readOnly, resolve, patch, getEditorRef, deps });

  const send = async (request: string, replaceId?: number) => {
    if (!online || limitReached || busy) return;
    const id = (seqRef.current += 1);
    const controller = new AbortController();
    abortRef.current = controller;
    drafts.reset();
    // 書き直しは、受け付けられるまで元のターンを残せるよう、取っておく。
    const at = replaceId === undefined ? -1 : turns.findIndex((turn) => turn.id === replaceId);
    const replaced = at >= 0 ? turns[at] : undefined;
    const keep = replaced && replaced.phase !== "error" ? replaced : undefined;
    const before = at >= 0 ? turns[at - 1] : turns.at(-1);
    const previous = before ? previousTurn(before) : undefined;
    setTurns((all) => [
      ...all.filter((turn) => turn.id !== replaceId),
      { id, request, parts: [], cites: [], phase: "streaming" },
    ]);
    const reinstate = (all: Turn[]) => (keep ? [...all.slice(0, at), keep, ...all.slice(at)] : all);
    let received = false;
    const editor = getEditorRef.current();
    const outcome = await runTurn({
      ask: deps.ask,
      input: {
        pageId,
        request,
        lines: editor ? fitLines(editorLines(editor)) : [],
        previous,
        signal: controller.signal,
      },
      onSnapshot: (snapshot) => {
        // 閉じたあとに、中断された問い合わせが強調を戻さないようにする。
        if (unmountedRef.current) return;
        if (snapshot.parts.length > 0 || snapshot.cites.length > 0) received = true;
        patch(id, snapshot);
        const current = getEditorRef.current();
        if (current) {
          highlightLines(current, citedLines(snapshot.cites, pageId));
          citeShownRef.current = false;
        }
      },
      onRemaining: (remaining) =>
        setUsage((now) => ({ limit: now?.limit ?? DEFAULT_LIMIT, remaining })),
    });
    if (outcome.kind === "limit") {
      setTurns((all) => reinstate(all.filter((turn) => turn.id !== id)));
      setUsage((now) => ({ limit: now?.limit ?? DEFAULT_LIMIT, remaining: 0 }));
      setRestored({ text: request });
      return;
    }
    // 失敗・拒否された書き直しは、途中まで流れていても元のターンを戻す。
    // 止めたときは、何も届いていなければ元を戻し、途中まで届いていればその答えを残す。
    if (outcome.kind === "error") setTurns((all) => reinstate(all));
    else if (outcome.kind === "stopped" && !received) {
      setTurns((all) => reinstate(all.filter((t) => t.id !== id)));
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
    citeShownRef.current = true;
    scrollToLine(editor, cite.from);
  };

  return {
    turns,
    usage,
    created: drafts.created,
    creating: drafts.creating,
    createFailed: drafts.createFailed,
    partial: drafts.partial,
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
    createPage: drafts.createPage,
    insert: drafts.insert,
    copy: drafts.copy,
    openCite,
  };
}
