import type { HtmlEscapedString } from "hono/utils/html";
import { QueryClient, type InfiniteData } from "@tanstack/query-core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "hono/jsx/dom";
import type { NoteVisibility, PageListItem, PageListResponse } from "../shared/types";
import {
  ApiError,
  createNote,
  fetchNote,
  fetchNotes,
  fetchPage,
  searchPages,
  type NoteDetail,
} from "./api";
import { lazyPage } from "./lib/lazy";
import { searchLoadedPages } from "./lib/localSearch";
import { hasLowRecoveryCodes } from "./lib/lowRecoveryCodes";
import { colorToken, noteColorToken, noteHome } from "./lib/notePresentation";
import { QueryClientContext, useQuery } from "./lib/query";
import { shouldInterceptClick } from "./lib/router";
import { signOut as signOutFlow } from "./lib/signOut";
import type { Me } from "./lib/session";
import {
  clearOfflineData,
  pageOutbox,
  pendingPageDetail,
  syncPendingPages,
  useOnline,
} from "./offline";
import { NoteDialog } from "./pages/NoteDialog";
import { NotesIndexPage } from "./pages/NotesIndexPage";
import { NotesPage } from "./pages/NotesPage";
import { ShareDialog } from "./pages/ShareDialog";
import { SignInPage } from "./pages/SignInPage";
import { router, useRoute } from "./routing";
import { secondFactorApi } from "./secondFactorApi";
import { session, useSession } from "./session";
import { AppHeader, Breadcrumb } from "./ui/AppHeader";
import { BrandMark } from "./ui/Icon";
import { SearchPalette } from "./ui/SearchPalette";

const EditorPage = lazyPage<{
  id: string;
  defaultNoteId: string;
  user: Me["user"];
  headerActions: HTMLElement | null;
  onShare?: (noteId: string) => void;
}>(() => import("./pages/EditorPage"));
const AiChatPage = lazyPage<Record<string, never>>(() => import("./pages/AiChatPage"));
const SecuritySettingsPage = lazyPage<{
  onSessionChange: () => void;
  onAccountDeleted: () => void;
}>(() => import("./pages/SecuritySettingsPage"));
const SecondFactorPage = lazyPage<{
  onSessionChange: () => void;
  onSignOut: () => Promise<boolean>;
}>(() => import("./pages/SecondFactorPage"));

// `offlineFirst`: run query functions even when the browser reports offline, so the
// service worker can answer from its cache instead of the query staying paused.
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, networkMode: "offlineFirst" } },
});

function loadedPages(noteId: string): PageListItem[] {
  const lists = queryClient.getQueriesData<InfiniteData<PageListResponse>>({
    queryKey: ["pages", noteId],
  });
  return [
    ...pageOutbox.list(noteId).map(pendingPageDetail),
    ...lists.flatMap(([, list]) => list?.pages.flatMap((page) => page.items) ?? []),
  ];
}

// HTTP エラーはフォールバックせずエラーにする(ネットワークに届かないときだけ代替)。
async function searchWithFallback(noteId: string, query: string) {
  if (!query) return { items: [], offline: false };
  try {
    return { items: (await searchPages(query)).items, offline: false };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return { items: searchLoadedPages(loadedPages(noteId), query), offline: true };
  }
}

function usePendingPageSync() {
  const [refused, setRefused] = useState<string[]>([]);
  const sync = useCallback(async () => {
    const result = await syncPendingPages(queryClient);
    if (result.refused.length) setRefused(result.refused.map((page) => page.title));
  }, []);

  useEffect(() => {
    const onOnline = () => void sync();
    onOnline();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [sync]);

  return { refused, sync };
}

const signOutEverywhere = () =>
  signOutFlow({
    endServerSession: async () => (await import("./authClient")).authClient.signOut(),
    clearOfflineData,
    clearQueries: () => queryClient.clear(),
    endLocalSession: () => session.signOut(),
  });

// サーバーのセッションはもう無い。端末に残るオフラインのデータと問い合わせの結果を捨て、サインイン画面へ移る。
const endDeletedAccount = () => {
  void clearOfflineData().catch(() => {});
  queryClient.clear();
  session.signOut();
  router.navigate("/notes", { replace: true });
};

// 同一オリジンの `<a href>` だけが対象。API リンク(OAuth コールバックなど)は触らない。
function useLinkInterception() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.pathname.startsWith("/api/")) return;
      const target = {
        origin: anchor.origin,
        target: anchor.target,
        hasDownload: anchor.hasAttribute("download"),
      };
      if (!shouldInterceptClick(event, target, location.origin)) return;
      event.preventDefault();
      router.navigate(anchor.pathname + anchor.search);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
}

function Shell({ me }: { me: Me }) {
  const route = useRoute();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shareNoteId, setShareNoteId] = useState<string>();
  const [creatingNote, setCreatingNote] = useState(false);
  const [headerActions, setHeaderActions] = useState<HTMLDivElement | null>(null);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const online = useOnline();
  useLinkInterception();
  const { refused, sync } = usePendingPageSync();

  // セキュリティ画面で残数が変わるので、画面を離れたときに取り直す。
  const checkRecoveryCodes = online && route?.value !== "security";
  const userId = me.user.id;
  const recoveryStatus = useQuery({
    queryKey: ["second-factor-status", userId],
    enabled: checkRecoveryCodes,
    queryFn: secondFactorApi.status,
  });
  useEffect(() => {
    if (!checkRecoveryCodes) {
      void queryClient.cancelQueries({ queryKey: ["second-factor-status", userId] });
    }
  }, [checkRecoveryCodes, userId]);
  const remaining = recoveryStatus.data?.recoveryCodesRemaining;
  const showRecoveryWarning =
    checkRecoveryCodes &&
    recoveryStatus.isEnabled &&
    recoveryStatus.isSuccess &&
    recoveryStatus.fetchStatus === "idle" &&
    remaining !== undefined &&
    hasLowRecoveryCodes(remaining);

  const pageId = route?.value === "editor" ? route.params.id : undefined;
  const pageQuery = useQuery({
    queryKey: ["page", pageId],
    enabled: !!pageId,
    queryFn: () => {
      if (!pageId) throw new Error("A page ID is required to load a page");
      const pending = pageOutbox.get(pageId);
      return pending ? Promise.resolve(pendingPageDetail(pending)) : fetchPage(pageId);
    },
  });
  const page = pageQuery.data?.id === pageId ? pageQuery.data : undefined;
  const params = new URLSearchParams(location.search);
  const [previousNoteId, setPreviousNoteId] = useState(me.defaultNoteId);
  const activeNoteId = page?.noteId ?? route?.params.noteId ?? me.defaultNoteId;
  const newRoute = route?.value === "new";
  const indexRoute = route?.value === "noteIndex";
  const noteId = newRoute
    ? params.get("note") || previousNoteId
    : indexRoute
      ? previousNoteId
      : activeNoteId;
  useLayoutEffect(() => {
    if (!newRoute && !indexRoute && router.current() === route) {
      setPreviousNoteId(activeNoteId);
      setShareNoteId(undefined);
    }
  }, [route, activeNoteId, newRoute, indexRoute]);
  const notes = useQuery({ queryKey: ["notes"], queryFn: fetchNotes });
  const noteQuery = useQuery({ queryKey: ["note", noteId], queryFn: () => fetchNote(noteId) });
  const knownNote = notes.data?.items.find(({ id }) => id === noteId);
  const note = noteQuery.data?.id === noteId ? noteQuery.data : knownNote;
  const noteTitle = note?.title ?? (noteId === me.defaultNoteId ? "マイノート" : "ノート");
  const homeHref = noteId === me.defaultNoteId ? "/notes" : noteHome(noteId);
  // A previously cached app can open offline before the new note metadata endpoints were visited.
  const role = pageId
    ? page?.role
    : (note?.role ?? (!online && noteId === me.defaultNoteId ? "owner" : undefined));
  const canCreate = !!role && role !== "viewer";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const signOut = async () => {
    if (!online || signingOut) return;
    setSignOutFailed(false);
    setSigningOut(true);
    const done = await signOutEverywhere().catch(() => false);
    if (done) router.navigate("/notes", { replace: true });
    else {
      setSigningOut(false);
      setSignOutFailed(true);
    }
  };

  const create = useCallback(
    (title: string, replace = false) => {
      const id = crypto.randomUUID();
      pageOutbox.add({ id, noteId, title, createdAt: Date.now() });
      router.navigate(`/notes/${id}`, { replace });
      void sync();
    },
    [noteId, sync],
  );
  const newTitle = params.get("title")?.trim() ?? "";
  useEffect(() => {
    // Effects can run after a newer navigation has already replaced this route.
    if (
      newRoute &&
      router.current() === route &&
      canCreate &&
      newTitle.length > 0 &&
      newTitle.length <= 200
    ) {
      create(newTitle, true);
    }
  }, [route, newRoute, canCreate, newTitle, create]);

  const createUntitled = () => {
    const time = new Intl.DateTimeFormat("ja-JP", { timeStyle: "medium" }).format(new Date());
    create(`新しいページ ${time}`);
  };

  const changeVisibility = (sharedNote: NoteDetail, visibility: NoteVisibility) => {
    queryClient.setQueryData(["note", sharedNote.id], { ...sharedNote, visibility });
    void queryClient.invalidateQueries({ queryKey: ["notes"], exact: true });
  };
  const shareCandidate =
    noteQuery.data?.id === shareNoteId
      ? noteQuery.data
      : notes.data?.items.find(({ id }) => id === shareNoteId);
  const shareNote = shareCandidate?.role === "owner" ? shareCandidate : undefined;
  const color = note ? noteColorToken(note) : colorToken(noteId);

  const createNoteAndOpen = async (title: string, noteColor: number | null) => {
    const { id } = await createNote(title, noteColor);
    setCreatingNote(false);
    router.navigate(noteHome(id));
    void queryClient.invalidateQueries({ queryKey: ["notes"], exact: true });
  };
  // 削除の完了までに別の画面へ移っていることがあるので、完了時の経路を見る
  const viewedNoteIdRef = useRef(noteId);
  useLayoutEffect(() => {
    viewedNoteIdRef.current = noteId;
  }, [noteId]);
  const noteRemoved = (removedId: string) => {
    if (removedId !== viewedNoteIdRef.current) return;
    const here = router.current();
    // ページ画面は、そのページのノートが分かるときだけ。読み込み中は別ノートへ移った直後かもしれない
    const pageNoteId =
      here?.value === "editor"
        ? queryClient.getQueryData<{ noteId?: string }>(["page", here.params.id])?.noteId
        : undefined;
    const stillThere =
      here?.value === "noteIndex" || here?.params.noteId === removedId || pageNoteId === removedId;
    if (stillThere) router.navigate("/notes");
  };

  return (
    <>
      <AppHeader
        lead={
          <>
            <a class="header-brand" href={homeHref} aria-label="Zedi">
              <BrandMark />
            </a>
            {pageId ? (
              <Breadcrumb
                items={[{ label: noteTitle, href: homeHref, color }, { label: page?.title ?? "…" }]}
              />
            ) : (
              <span class="header-note">
                <span style={{ backgroundColor: color }} aria-hidden="true" />
                {noteTitle}
              </span>
            )}
          </>
        }
        onOpenSearch={() => setPaletteOpen(true)}
        onNewPage={canCreate ? createUntitled : undefined}
        compactNewPage={Boolean(pageId)}
        actions={pageId && <div ref={setHeaderActions} class="header-page-actions" />}
        menu={{
          items: [
            {
              href: homeHref,
              label: "すべてのページ",
              icon: "grid",
              current: route?.value === "notes",
            },
            {
              href: "/ai",
              label: "AI と書く",
              icon: "pen",
              tone: "accent",
              current: route?.value === "ai",
            },
            {
              href: "/settings/security",
              label: "セキュリティ",
              icon: "shield",
              tone: "ok",
              current: route?.value === "security",
            },
          ],
          notes: notes.data?.items.map((item) => ({
            href: item.id === me.defaultNoteId ? "/notes" : noteHome(item.id),
            label: item.title,
            color: noteColorToken(item),
            initial: [...item.title][0] ?? "",
            current: item.id === noteId,
            sharedBy: item.role === "owner" ? undefined : item.ownerName,
          })),
          onNewNote: () => setCreatingNote(true),
          allNotesHref: "/n",
        }}
        user={{
          ...me.user,
          color: colorToken(me.user.id),
          online,
          signingOut,
          onSignOut: () => void signOut(),
        }}
      />
      {(!online || signOutFailed || refused.length > 0 || showRecoveryWarning) && (
        <div class="shell-banners">
          {!online && (
            <p role="status" class="warn-band" data-testid="offline-banner">
              オフラインです。編集とページ作成はこの端末に保存され、接続が戻ると同期されます。
            </p>
          )}
          {signOutFailed && (
            <p role="alert" class="warn-band">
              サインアウトできませんでした。時間をおいて再度お試しください。
            </p>
          )}
          {refused.length > 0 && (
            <p role="alert" class="warn-band">
              次のページはサーバーに作成できませんでした: {refused.join("、")}
            </p>
          )}
          {showRecoveryWarning && (
            <p role="status" class="warn-band" data-testid="recovery-codes-low-banner">
              {remaining === 0
                ? "復旧用コードが残っていません。"
                : `復旧用コードが残り ${remaining} 個です。`}{" "}
              <a href="/settings/security">セキュリティの画面で作り直す</a>
            </p>
          )}
        </div>
      )}
      <main class="content">
        {route?.value === "notes" && (
          <NotesPage
            key={noteId}
            noteId={noteId}
            note={note}
            tag={params.get("tag") ?? undefined}
            onCreate={canCreate ? createUntitled : undefined}
            onShare={note?.role === "owner" ? () => setShareNoteId(noteId) : undefined}
          />
        )}
        {pageId && (
          <EditorPage
            id={pageId}
            defaultNoteId={me.defaultNoteId}
            user={me.user}
            headerActions={headerActions}
            onShare={note?.role === "owner" ? setShareNoteId : undefined}
          />
        )}
        {newRoute &&
          (!newTitle || newTitle.length > 200 ? (
            <p role="alert">ページ名を 1〜200 文字で指定してください。</p>
          ) : role === "viewer" || (!role && noteQuery.isError) ? (
            <p role="alert">このノートにページを作成できません。</p>
          ) : (
            <p class="muted">ページを作成しています…</p>
          ))}
        {indexRoute && (
          <NotesIndexPage
            userId={me.user.id}
            currentNoteId={noteId}
            onCreate={() => setCreatingNote(true)}
            onShare={setShareNoteId}
            onRemoved={noteRemoved}
          />
        )}
        {route?.value === "ai" && <AiChatPage />}
        {route?.value === "security" && (
          <SecuritySettingsPage
            onSessionChange={() => void session.refresh()}
            onAccountDeleted={endDeletedAccount}
          />
        )}
        {!route && <p class="muted">ページが見つかりません。</p>}
      </main>
      {shareNote && (
        <ShareDialog
          key={shareNote.id}
          note={shareNote}
          homeHref={noteHome(shareNote.id)}
          onClose={() => setShareNoteId(undefined)}
          onVisibilityChange={(visibility) => changeVisibility(shareNote, visibility)}
        />
      )}
      {creatingNote && (
        <NoteDialog
          mode="create"
          onClose={() => setCreatingNote(false)}
          onSubmit={createNoteAndOpen}
        />
      )}
      {paletteOpen && (
        <SearchPalette
          search={(query) => searchWithFallback(noteId, query)}
          noteId={noteId}
          noteTitle={noteTitle}
          canCreate={canCreate}
          online={online}
          onClose={() => setPaletteOpen(false)}
          onSelect={(result) => {
            setPaletteOpen(false);
            router.navigate(`/notes/${result.id}`);
          }}
          onCreate={(title) => {
            setPaletteOpen(false);
            router.navigate(
              `/new?title=${encodeURIComponent(title)}&note=${encodeURIComponent(noteId)}`,
            );
          }}
          onAskAi={() => {
            setPaletteOpen(false);
            router.navigate("/ai");
          }}
        />
      )}
    </>
  );
}

function Gate() {
  const state = useSession();
  useEffect(() => {
    void session.refresh();
  }, []);
  useEffect(() => {
    if (state.status === "signedOut") queryClient.clear();
  }, [state.status]);
  if (state.status === "loading") return <p class="muted splash">読み込み中…</p>;
  if (state.status === "unavailable") {
    return (
      <div class="splash">
        <p role="alert">
          サーバーに接続できません。オフラインで使うには一度オンラインで開いてください。
        </p>
        <button type="button" class="primary-button" onClick={() => void session.refresh()}>
          再試行
        </button>
      </div>
    );
  }
  if (state.status === "signedOut") return <SignInPage />;
  if (state.status === "secondFactor") {
    return (
      <SecondFactorPage
        onSessionChange={() => void session.refresh()}
        onSignOut={signOutEverywhere}
      />
    );
  }
  return <Shell me={state.me} />;
}

export function App(): HtmlEscapedString | Promise<HtmlEscapedString> {
  return (
    <QueryClientContext.Provider value={queryClient}>
      <Gate />
    </QueryClientContext.Provider>
  );
}
