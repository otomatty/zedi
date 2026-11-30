import type { HtmlEscapedString } from "hono/utils/html";
import {
  createPortal,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "hono/jsx/dom";
import { IndexeddbPersistence } from "y-indexeddb";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";
import { LONG_PAGE_BLOCKS } from "../../shared/import/splitDocument";
import type { PageCard as PageCardData, PageDetail } from "../../shared/types";
import {
  ApiError,
  fetchConnections,
  fetchPage,
  fetchPageList,
  searchPages,
  setPagePinned,
} from "../api";
import { createEditor, type LinkTarget } from "../editor/createEditor";
import { isLongPage, watchPageSize } from "../editor/pageSize";
import { parseExcerpt } from "../lib/excerpt";
import { personColor } from "../lib/notePresentation";
import { QueryClientContext, useQuery } from "../lib/query";
import type { Me } from "../lib/session";
import { pageDocName, pageOutbox, pendingPageDetail, useOnline, usePendingPages } from "../offline";
import { AvatarStack } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { CardGrid, CardGridItem } from "../ui/CardGrid";
import { IconButton } from "../ui/IconButton";
import { PageCard } from "../ui/PageCard";
import { StatusPill } from "../ui/StatusPill";
import "./EditorPage.css";

const STATUS_LABEL = {
  connecting: "接続中",
  synced: "同期済み",
  local: "この端末に保存",
} as const;

const CONNECTIONS_REFRESH_DELAY = 3_000;
const CONNECTIONS_REFRESH_INTERVAL = 10_000;

type Participant = { name: string; color?: string };

interface EditorPageProps {
  id: string;
  defaultNoteId: string;
  user?: Me["user"];
  headerActions?: HTMLElement | null;
  onShare?: (noteId: string) => void;
}

const caretMode = (value: string | null) =>
  value === "0" ? "off" : value === "tiptap" ? "tiptap" : "shared";

/**
 * WikiLink suggestions: full-text search for a query, the note's recent pages otherwise.
 * WikiLink 候補。入力があれば全文検索、なければノートの最近のページ。
 */
async function searchTargets(noteId: string, query: string): Promise<LinkTarget[]> {
  const items = query.trim()
    ? (await searchPages(query)).items
    : (await fetchPageList(noteId, null)).items;
  return items.slice(0, 8).map((p) => ({ id: p.id, title: p.title }));
}

const newPageHref = (title: string, noteId: string) =>
  `/new?title=${encodeURIComponent(title)}&note=${encodeURIComponent(noteId)}`;

function ConnectedCard({ page }: { page: PageCardData }) {
  return (
    <CardGridItem>
      <PageCard
        href={`/notes/${encodeURIComponent(page.id)}`}
        title={page.title}
        excerpt={parseExcerpt(page.preview)}
        thumbnailUrl={page.thumbnailUrl}
        pinned={page.pinned}
      />
    </CardGridItem>
  );
}

function Connections({ id, noteId }: { id: string; noteId: string }) {
  const connections = useQuery({
    queryKey: ["connections", id],
    queryFn: () => fetchConnections(id),
  }).data;
  if (!connections) return null;
  const { backlinks, groups, missing } = connections;
  if (!backlinks.length && !groups.length && !missing.length) return null;

  return (
    <section class="editor-connections" aria-label="つながり">
      {backlinks.length > 0 && (
        <CardGrid>
          {backlinks.map((page) => (
            <ConnectedCard key={page.id} page={page} />
          ))}
        </CardGrid>
      )}
      {groups.map(({ bridge, pages }) => (
        <CardGrid key={bridge.title}>
          <CardGridItem>
            <PageCard
              variant="bridge"
              title={bridge.title}
              href={
                bridge.pageId
                  ? `/notes/${encodeURIComponent(bridge.pageId)}`
                  : newPageHref(bridge.title, noteId)
              }
            />
          </CardGridItem>
          {pages.map((page) => (
            <ConnectedCard key={page.id} page={page} />
          ))}
        </CardGrid>
      ))}
      {missing.length > 0 && (
        <CardGrid>
          {missing.map(({ title }) => (
            <CardGridItem key={title}>
              <PageCard variant="missing" title={title} href={newPageHref(title, noteId)} />
            </CardGridItem>
          ))}
        </CardGrid>
      )}
    </section>
  );
}

/**
 * Collaborative editor page (lazy-loaded chunk): Tiptap + Y.js synced through the
 * `PageRoom` Durable Object via y-partyserver. Viewers get a read-only editor.
 * 共同編集ページ（遅延読み込み）。閲覧者は読み取り専用。
 */
export default function EditorPage(
  props: EditorPageProps,
): HtmlEscapedString | Promise<HtmlEscapedString> {
  return <Editor key={props.id} {...props} />;
}

function Editor({ id, defaultNoteId, user, headerActions, onShare }: EditorPageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<ReturnType<typeof createEditor> | null>(null);
  const queryClient = useContext(QueryClientContext);
  // A page created offline is shown from the outbox until the server has it.
  const page = useQuery({
    queryKey: ["page", id],
    queryFn: () => {
      const pending = pageOutbox.get(id);
      return pending ? Promise.resolve(pendingPageDetail(pending)) : fetchPage(id);
    },
  });
  const pending = usePendingPages().some((p) => p.id === id);
  const providerRef = useRef<YProvider | null>(null);
  const [status, setStatus] = useState<keyof typeof STATUS_LABEL>("connecting");
  const online = useOnline();
  const shownStatus = online ? status : "local";
  const [peers, setPeers] = useState<Participant[]>([]);
  const [textblocks, setTextblocks] = useState(0);
  const [pinUpdating, setPinUpdating] = useState(false);
  const [pinFailed, setPinFailed] = useState(false);
  const noteId = page.data?.noteId ?? defaultNoteId;
  const readOnly = page.data?.role === "viewer";
  const owner = page.data?.role === "owner";
  const pinned = page.data?.pinned ?? false;
  const userName = user?.name || user?.email || "自分";
  const userColor = personColor(user?.id ?? userName);
  const ready = page.status === "success";
  const noteIdRef = useRef(noteId);
  const userRef = useRef({ name: userName, color: userColor });
  useLayoutEffect(() => {
    noteIdRef.current = noteId;
  }, [noteId]);

  useLayoutEffect(() => {
    userRef.current = { name: userName, color: userColor };
  }, [userName, userColor]);

  // Own the editor from the DOM commit through its cleanup, even across rapid renders.
  useLayoutEffect(() => {
    const element = hostRef.current;
    if (!element || !ready) return;

    const mountEditor = (collaboration?: Parameters<typeof createEditor>[0]["collaboration"]) => {
      const editor = createEditor({
        element,
        collaboration,
        searchTargets: (query) => searchTargets(noteIdRef.current, query),
      });
      editorRef.current = editor;
      const stopWatchingSize = watchPageSize(editor, setTextblocks);
      window.__zediApp = { ...window.__zediApp, editor, doc: collaboration?.doc };
      return () => {
        stopWatchingSize();
        editor.destroy();
        element.replaceChildren();
        editorRef.current = null;
        if (window.__zediApp?.editor === editor) {
          window.__zediApp = { ...window.__zediApp, editor: undefined, doc: undefined };
        }
      };
    };

    // Investigation switches: `?collab=0` (no Y.js), `?caret=0|tiptap` (no carets / Tiptap's),
    // `?cv=1` (content-visibility on blocks) — used by scripts/measure.mjs.
    const params = new URLSearchParams(location.search);
    element.classList.toggle("cv", params.get("cv") === "1");
    if (params.get("collab") === "0") {
      const destroyEditor = mountEditor();
      setStatus("synced");
      performance.mark("editor:synced");
      return destroyEditor;
    }

    const doc = new Y.Doc();
    // Local copy in IndexedDB: the page opens and accepts edits offline; Y.js merges them
    // with the server when the provider connects.
    const persistence = new IndexeddbPersistence(pageDocName(id), doc);
    const waitingForServer = pageOutbox.get(id) !== undefined;
    const provider = new YProvider(location.host, id, doc, {
      party: "page-room",
      protocol: location.protocol === "https:" ? "wss" : "ws",
      // The room rejects pages the server does not know yet; connect once the page is created.
      connect: !waitingForServer,
    });
    providerRef.current = provider;
    setStatus(waitingForServer ? "local" : "connecting");
    const participant = userRef.current;
    provider.awareness.setLocalStateField("user", participant);
    const destroyEditor = mountEditor({
      doc,
      provider,
      user: participant,
      carets: caretMode(params.get("caret")),
    });

    let trailingRefresh: ReturnType<typeof setTimeout> | undefined;
    let periodicRefresh: ReturnType<typeof setTimeout> | undefined;
    let lastUpdateAt = 0;
    const canRefreshConnections = () => navigator.onLine && !pageOutbox.get(id);
    const refreshConnections = () => {
      if (canRefreshConnections()) {
        void queryClient?.invalidateQueries({ queryKey: ["connections", id] });
      }
    };
    const onDocumentUpdate = () => {
      if (!canRefreshConnections()) return;
      lastUpdateAt = Date.now();
      clearTimeout(trailingRefresh);
      // Allow time for PageRoom's 2 s debounce and the D1 projection.
      trailingRefresh = setTimeout(() => {
        clearTimeout(periodicRefresh);
        periodicRefresh = undefined;
        refreshConnections();
      }, CONNECTIONS_REFRESH_DELAY);
      periodicRefresh ??= setTimeout(() => {
        periodicRefresh = undefined;
        // Keep the trailing refresh to catch projections that are still in flight.
        if (Date.now() - lastUpdateAt < CONNECTIONS_REFRESH_DELAY) refreshConnections();
      }, CONNECTIONS_REFRESH_INTERVAL);
    };

    const onSync = (synced: boolean) => {
      setStatus(synced ? "synced" : "connecting");
      if (synced) performance.mark("editor:synced");
    };
    const onStatus = ({ status: s }: { status: string }) => {
      if (s === "disconnected") setStatus("local");
      if (s === "connecting") setStatus("connecting");
    };
    const onAwareness = () => {
      const next: Participant[] = [];
      const seen = new Set<string>();
      for (const state of provider.awareness.getStates().values()) {
        const user = state.user as { name?: unknown; color?: unknown } | undefined;
        if (typeof user?.name !== "string" || !user.name) continue;
        const awarenessColor = typeof user.color === "string" ? user.color : undefined;
        const identity = JSON.stringify([user.name, awarenessColor]);
        if (seen.has(identity)) continue;
        seen.add(identity);
        const color =
          awarenessColor && /^#[0-9a-f]{6}$/i.test(awarenessColor) ? awarenessColor : undefined;
        next.push({ name: user.name, color });
      }
      // Cursor moves also emit awareness changes. Only re-render for participant changes.
      setPeers((current) =>
        next.length === current.length &&
        next.every(
          (peer, index) =>
            peer.name === current[index]?.name && peer.color === current[index]?.color,
        )
          ? current
          : next,
      );
    };
    provider.on("sync", onSync);
    provider.on("status", onStatus);
    provider.awareness.on("change", onAwareness);
    doc.on("update", onDocumentUpdate);
    onAwareness();
    performance.mark("editor:mounted");

    return () => {
      doc.off("update", onDocumentUpdate);
      clearTimeout(trailingRefresh);
      clearTimeout(periodicRefresh);
      provider.off("sync", onSync);
      provider.off("status", onStatus);
      provider.awareness.off("change", onAwareness);
      destroyEditor();
      providerRef.current = null;
      provider.destroy();
      void persistence.destroy();
      doc.destroy();
    };
  }, [id, ready, queryClient]);

  useLayoutEffect(() => {
    editorRef.current?.setEditable(!readOnly);
  }, [id, ready, readOnly]);

  useLayoutEffect(() => {
    providerRef.current?.awareness.setLocalStateField("user", userRef.current);
  }, [userName, userColor]);

  useEffect(() => {
    if (!pending && providerRef.current && !providerRef.current.shouldConnect) {
      setStatus("connecting");
      void providerRef.current.connect();
    }
  }, [pending]);

  const togglePinned = async () => {
    setPinUpdating(true);
    setPinFailed(false);
    try {
      await setPagePinned(id, !pinned);
      queryClient?.setQueryData<PageDetail>(
        ["page", id],
        (data) => data && { ...data, pinned: !pinned },
      );
      void queryClient?.invalidateQueries({ queryKey: ["pinned", noteId] });
      void queryClient?.invalidateQueries({ queryKey: ["pages", noteId] });
      void queryClient?.invalidateQueries({ queryKey: ["connections"] });
    } catch {
      setPinFailed(true);
    } finally {
      setPinUpdating(false);
    }
  };

  if (page.status === "error") {
    const missing = page.error instanceof ApiError && page.error.status === 404;
    return <p role="alert">{missing ? "ページが見つかりません。" : "読み込みに失敗しました。"}</p>;
  }

  return (
    <div class="editor-page">
      {headerActions &&
        page.data &&
        createPortal(
          <div class="editor-actions">
            <StatusPill
              status={shownStatus}
              testId="sync-status"
              label={`${STATUS_LABEL[shownStatus]}${readOnly ? " ・ 閲覧のみ" : ""}`}
            />
            {peers.length > 0 && <AvatarStack people={peers} />}
            {!readOnly && !pending && (
              <IconButton
                icon="pin"
                label="ピン留め"
                pressed={pinned}
                variant={pinned ? "filled" : "ghost"}
                disabled={pinUpdating || !online}
                onClick={() => void togglePinned()}
              />
            )}
            {owner && onShare && (
              <Button icon="share" onClick={() => onShare(noteId)}>
                共有
              </Button>
            )}
          </div>,
          headerActions,
        )}
      <section class="editor-sheet">
        <h1>{page.data?.title ?? "…"}</h1>
        {pinFailed && (
          <p role="alert" class="editor-warning">
            ピン留めを更新できませんでした。
          </p>
        )}
        {isLongPage(textblocks) && (
          <p role="status" class="editor-warning" data-testid="long-page-warning">
            このページは {textblocks.toLocaleString()} ブロックあります。
            {LONG_PAGE_BLOCKS.toLocaleString()}{" "}
            ブロックを超えると共同編集の入力が遅くなるため、見出しごとに別ページへ分けてください。
          </p>
        )}
        <div ref={hostRef} class="editor-host" data-testid="editor" />
      </section>
      {page.status === "success" && !pending && <Connections id={id} noteId={noteId} />}
    </div>
  );
}
