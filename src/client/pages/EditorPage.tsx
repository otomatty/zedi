import type { InfiniteData, QueryClient } from "@tanstack/query-core";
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
import type {
  PageCard as PageCardData,
  PageDetail,
  PageListItem,
  PageListResponse,
} from "../../shared/types";
import {
  ApiError,
  fetchConnections,
  fetchPage,
  fetchPageList,
  searchPages,
  setPagePinned,
  setPageTitle,
  uploadImage,
} from "../api";
import {
  createEditor,
  imageTargetValid,
  insertImages,
  normalizeLinkTitle,
  trackImage,
  untrackImage,
  type LinkTarget,
} from "../editor/createEditor";
import { AiPanel } from "../ai/AiPanel";
import { ImageInsertDialog } from "../editor/ImageInsertDialog";
import { canInsertImages, type ImageHost } from "../editor/imageUpload";
import { isLongPage, watchPageSize } from "../editor/pageSize";
import { searchLoadedPages } from "../lib/localSearch";
import { parseExcerpt } from "../lib/excerpt";
import { personColor } from "../lib/notePresentation";
import { createSpacedRunner, watchSessionEnded } from "../lib/watchSessionEnded";
import { QueryClientContext, useQuery } from "../lib/query";
import type { Me } from "../lib/session";
import { session } from "../session";
import { pageDocName, pageOutbox, pendingPageDetail, useOnline, usePendingPages } from "../offline";
import { AvatarStack } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { CardGrid, CardGridItem } from "../ui/CardGrid";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { PageCard } from "../ui/PageCard";
import { StatusPill } from "../ui/StatusPill";
import { Toast } from "../ui/Toast";
import { useToast } from "../ui/useToast";
import "./EditorPage.css";

const IMAGE_GONE_MESSAGE = "置き換える画像が見つかりませんでした";

const STATUS_LABEL = {
  connecting: "接続中",
  synced: "同期済み",
  local: "この端末に保存",
} as const;

const CONNECTIONS_REFRESH_DELAY = 3_000;
const CONNECTIONS_REFRESH_INTERVAL = 10_000;
const SESSION_CONFIRM_INTERVAL = 30_000;
// 画面をまたいで間引く。再接続の拒否が続いても /api/me を叩き続けない。
const confirmSignedInSpaced = createSpacedRunner(
  () => void session.confirmSignedIn(),
  SESSION_CONFIRM_INTERVAL,
  Date.now,
  () => navigator.onLine,
);

type Participant = { name: string; color?: string };

interface EditorPageProps {
  id: string;
  defaultNoteId: string;
  user?: Me["user"];
  headerActions?: HTMLElement | null;
  onShare?: (noteId: string) => void;
  onPageQueued?: () => void;
}

const caretMode = (value: string | null) =>
  value === "0" ? "off" : value === "tiptap" ? "tiptap" : "shared";

async function searchTargets(
  noteId: string,
  query: string,
  queryClient: QueryClient | null,
): Promise<LinkTarget[]> {
  const key = normalizeLinkTitle(query);
  const pending = pageOutbox.list(noteId).map(pendingPageDetail);
  const lists =
    queryClient?.getQueriesData<InfiniteData<PageListResponse>>({
      queryKey: ["pages", noteId],
    }) ?? [];
  const pages = [
    ...pending,
    ...lists.flatMap(([, list]) => list?.pages.flatMap((page) => page.items) ?? []),
  ];

  let serverItems: PageListItem[] | undefined;
  if (navigator.onLine) {
    try {
      serverItems = key
        ? (await searchPages(query)).items
        : (await fetchPageList(noteId, null)).items;
    } catch (error) {
      if (error instanceof ApiError) throw error;
    }
  }

  const local = serverItems ? pending : pages;
  const matches = key ? searchLoadedPages(local, query, local.length) : local;
  const items = [...matches, ...(serverItems ?? [])];
  const matchesTitle = (page: PageListItem) => normalizeLinkTitle(page.title) === key;
  const exact =
    key && (items.find(matchesTitle) ?? (serverItems ? pages.find(matchesTitle) : undefined));
  const ordered = exact ? [exact, ...items] : items;
  const seen = new Set<string>();
  return ordered
    .filter(({ id }) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, 8)
    .map(({ id, title }) => ({ id, title }));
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

export default function EditorPage(
  props: EditorPageProps,
): HtmlEscapedString | Promise<HtmlEscapedString> {
  return <Editor key={props.id} {...props} />;
}

function Editor({
  id,
  defaultNoteId,
  user,
  headerActions,
  onShare,
  onPageQueued,
}: EditorPageProps) {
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
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const titleDraftRef = useRef<string | null>(null);
  const [titleUpdating, setTitleUpdating] = useState(false);
  const [titleFailed, setTitleFailed] = useState(false);
  const titleUpdatingRef = useRef(false);
  const [imageDialog, setImageDialog] = useState<{ replaceId?: number } | null>(null);
  const [draggingImages, setDraggingImages] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const toast = useToast();
  const closeImageDialog = () => {
    const replaceId = imageDialog?.replaceId;
    const editor = editorRef.current;
    if (replaceId !== undefined && editor) untrackImage(editor, replaceId);
    setImageDialog(null);
  };
  const showToastRef = useRef(toast.show);
  const noteId = page.data?.noteId ?? defaultNoteId;
  const savedTitle = page.data?.title;
  const readOnly = page.data?.role === "viewer";
  const owner = page.data?.role === "owner";
  const pinned = page.data?.pinned ?? false;
  const userName = user?.name || user?.email || "自分";
  const userColor = personColor(user?.id ?? userName);
  const ready = page.status === "success";
  const aiConnections = useQuery({
    queryKey: ["connections", id],
    queryFn: () => fetchConnections(id),
    enabled: aiOpen && ready && !pending,
  }).data;
  const noteIdRef = useRef(noteId);
  const onPageQueuedRef = useRef(onPageQueued);
  const userRef = useRef({ name: userName, color: userColor });
  useLayoutEffect(() => {
    noteIdRef.current = noteId;
    showToastRef.current = toast.show;
    onPageQueuedRef.current = onPageQueued;
  }, [noteId, toast.show, onPageQueued]);

  useLayoutEffect(() => {
    userRef.current = { name: userName, color: userColor };
  }, [userName, userColor]);

  // Own the editor from the DOM commit through its cleanup, even across rapid renders.
  useLayoutEffect(() => {
    const element = hostRef.current;
    if (!element || !ready) return;

    const mountEditor = (collaboration?: Parameters<typeof createEditor>[0]["collaboration"]) => {
      const images: ImageHost = {
        noteId: () => noteIdRef.current,
        isOnline: () => navigator.onLine,
        notify: (messages) => showToastRef.current(messages),
        upload: uploadImage,
        openInsertDialog: (replacePos) => {
          if (!canInsertImages(images)) return;
          if (replacePos === undefined) {
            setImageDialog({});
            return;
          }
          const replaceId = trackImage(editor, replacePos);
          if (replaceId !== null) setImageDialog({ replaceId });
        },
        onDragChange: setDraggingImages,
      };
      const editor = createEditor({
        element,
        collaboration,
        searchTargets: (query) => searchTargets(noteIdRef.current, query, queryClient),
        createTarget: (title) => {
          const id = crypto.randomUUID();
          pageOutbox.add({ id, noteId: noteIdRef.current, title, createdAt: Date.now() });
          onPageQueuedRef.current?.();
          return { id, title };
        },
        images,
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
    const stopWatchingSession = watchSessionEnded(
      provider,
      () => void session.refresh(),
      confirmSignedInSpaced,
    );
    provider.on("status", onStatus);
    provider.awareness.on("change", onAwareness);
    doc.on("update", onDocumentUpdate);
    onAwareness();
    performance.mark("editor:mounted");

    return () => {
      doc.off("update", onDocumentUpdate);
      clearTimeout(trailingRefresh);
      clearTimeout(periodicRefresh);
      stopWatchingSession();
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

  // エディタの外へドロップしても、重ね表示が残らないようにする。
  useEffect(() => {
    const stop = () => setDraggingImages(false);
    document.addEventListener("drop", stop, true);
    document.addEventListener("dragend", stop, true);
    return () => {
      document.removeEventListener("drop", stop, true);
      document.removeEventListener("dragend", stop, true);
    };
  }, []);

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

  const updateTitleDraft = (draft: string | null) => {
    titleDraftRef.current = draft;
    setTitleDraft(draft);
  };

  const saveTitle = async (field: HTMLInputElement) => {
    if (savedTitle === undefined || titleDraftRef.current === null || titleUpdatingRef.current)
      return;
    const title = titleDraftRef.current.trim();
    if (!online || !title || title === savedTitle) {
      field.value = savedTitle;
      updateTitleDraft(null);
      return;
    }
    titleUpdatingRef.current = true;
    setTitleUpdating(true);
    setTitleFailed(false);
    const pageKey = ["page", id];
    try {
      await queryClient?.cancelQueries({ queryKey: pageKey });
      await setPageTitle(id, title);
      queryClient?.setQueryData<PageDetail>(pageKey, (data) => data && { ...data, title });
      // ページ詳細の GET で Service Worker のオフライン用キャッシュも更新する。
      void queryClient?.invalidateQueries({ queryKey: pageKey });
      void queryClient?.invalidateQueries({ queryKey: ["pinned", noteId] });
      void queryClient?.invalidateQueries({ queryKey: ["pages", noteId] });
      void queryClient?.invalidateQueries({ queryKey: ["connections"] });
      void queryClient?.invalidateQueries({ queryKey: ["search"] });
    } catch {
      setTitleFailed(true);
    } finally {
      updateTitleDraft(null);
      setTitleUpdating(false);
      titleUpdatingRef.current = false;
    }
  };

  if (page.status === "error") {
    const missing = page.error instanceof ApiError && page.error.status === 404;
    return <p role="alert">{missing ? "ページが見つかりません。" : "読み込みに失敗しました。"}</p>;
  }

  return (
    <div class="editor-layout">
      <div class="editor-page">
        {headerActions &&
          page.data &&
          createPortal(
            <div class="editor-actions">
              <StatusPill
                status={shownStatus}
                testId="sync-status"
                label={`${STATUS_LABEL[shownStatus]}${readOnly ? " ・ 閲覧のみ" : ""}`}
                quiet={!readOnly}
              />
              {peers.length > 1 && <AvatarStack people={peers} />}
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
              {!pending && (
                <Button
                  icon="pen"
                  class="ai-trigger"
                  aria-pressed={aiOpen}
                  onClick={() => setAiOpen((open) => !open)}
                >
                  AI と書く
                </Button>
              )}
              {owner && onShare && (
                <Button icon="share" onClick={() => onShare(noteId)}>
                  共有
                </Button>
              )}
            </div>,
            headerActions,
          )}
        <section class={draggingImages ? "editor-sheet dragging" : "editor-sheet"}>
          <h1>
            {savedTitle !== undefined && !readOnly && !pending ? (
              <input
                class="editor-title"
                aria-label="ページのタイトル"
                value={titleDraft ?? savedTitle}
                maxLength={200}
                disabled={!online || titleUpdating}
                onInput={(event: Event) =>
                  updateTitleDraft((event.currentTarget as HTMLInputElement).value)
                }
                onBlur={(event: FocusEvent) =>
                  void saveTitle(event.currentTarget as HTMLInputElement)
                }
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.isComposing) return;
                  const field = event.currentTarget as HTMLInputElement;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void saveTitle(field);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    field.value = savedTitle;
                    updateTitleDraft(null);
                  }
                }}
              />
            ) : (
              (savedTitle ?? "…")
            )}
          </h1>
          {titleFailed && (
            <p role="alert" class="editor-warning">
              タイトルを変更できませんでした。
            </p>
          )}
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
          {draggingImages && (
            <div class="drop-overlay" aria-hidden="true">
              <span class="drop-icon">
                <Icon name="image" size={28} />
              </span>
              <strong>ドロップして画像を挿入</strong>
              <span>PNG・JPEG・GIF・WebP、10 MB まで ・ 複数まとめて入れられます</span>
            </div>
          )}
        </section>
        {imageDialog && (
          <ImageInsertDialog
            mode={imageDialog.replaceId === undefined ? "insert" : "replace"}
            onClose={closeImageDialog}
            onSubmit={(input) => {
              const { replaceId } = imageDialog;
              const editor = editorRef.current;
              setImageDialog(null);
              if (!editor) return;
              if (replaceId === undefined) {
                insertImages(editor, [input]);
                return;
              }
              const found = imageTargetValid(editor, replaceId);
              if (found) insertImages(editor, [input], { replaceId });
              untrackImage(editor, replaceId);
              if (!found) toast.show([IMAGE_GONE_MESSAGE]);
            }}
          />
        )}
        <Toast messages={toast.messages} />
        {page.status === "success" && !pending && <Connections id={id} noteId={noteId} />}
      </div>
      {aiOpen && page.data && !pending && (
        <AiPanel
          pageId={id}
          noteId={noteId}
          pageTitle={page.data.title}
          readOnly={readOnly}
          online={online}
          connections={aiConnections}
          getEditor={() => editorRef.current}
          onClose={() => setAiOpen(false)}
        />
      )}
      {!aiOpen && page.data && !pending && (
        <button type="button" class="ai-fab" onClick={() => setAiOpen(true)}>
          <Icon name="pen" />
          AI と書く
        </button>
      )}
    </div>
  );
}
