import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryFunctionContext,
} from "@tanstack/react-query";
import { useAuth, useUser } from "@/hooks/auth/useAuth";
import { createApiClient } from "@/lib/api";
import type {
  NoteListItem,
  GetNoteResponse,
  NoteMemberItem,
  DiscoverResponse,
  NotePageWindowInclude,
  NotePageWindowItem,
  NotePageWindowResponse,
} from "@/lib/api/types";
import type { Note, NoteAccess, NoteMember, NoteMemberRole } from "@/types/note";
import type { Page, PageSummary } from "@/types/page";
import type { SelectedTags } from "@/types/tagFilter";
import { serializeTagsParam } from "@/lib/noteTagFilterBar/urlTagsCodec";

export type NotePageSummary = PageSummary & { addedByUserId: string };

export interface NotePageTitle {
  id: string;
  title: string;
  isDeleted: boolean;
  updatedAt: number;
}

/** myNote は userId 単位、titleIndex は認証プリンシパル単位でキーを分ける(別アカウントや role の違いでキャッシュ・ETag を混ぜない)。 */
export const noteKeys = {
  all: ["notes"] as const,
  lists: () => [...noteKeys.all, "list"] as const,
  list: (userId: string, userEmail?: string) =>
    [...noteKeys.lists(), userId, userEmail ?? ""] as const,
  myNote: (userId: string) => [...noteKeys.all, "me", userId] as const,
  details: () => [...noteKeys.all, "detail"] as const,
  detail: (noteId: string, userId?: string, userEmail?: string) =>
    [...noteKeys.details(), noteId, userId ?? "", userEmail ?? ""] as const,
  detailsByNoteId: (noteId: string) => [...noteKeys.details(), noteId] as const,
  publicList: (sort: string, limit: number, offset: number) =>
    [...noteKeys.all, "public", sort, limit, offset] as const,
  pages: () => [...noteKeys.all, "pages"] as const,
  page: (noteId: string, pageId: string) => [...noteKeys.pages(), noteId, pageId] as const,
  pagesWindow: (
    noteId: string,
    userId: string,
    userEmail: string | undefined,
    include: ReadonlyArray<NotePageWindowInclude>,
    pageSize: number,
    tagFilter: SelectedTags = { kind: "none-selected" },
  ) =>
    [
      ...noteKeys.pages(),
      "window",
      noteId,
      userId,
      userEmail ?? "",
      [...include].sort().join(","),
      pageSize,
      // タグフィルタの正規化文字列を queryKey に混ぜることで、フィルタが変わると
      // React Query が別 query 扱いし、既存 InfiniteData と混ざらない。
      // Folding the serialized filter into the key forces React Query to treat
      // each filter as a distinct query, preventing stale `InfiniteData`
      // windows from polluting the next filter state.
      serializeTagsParam(tagFilter) ?? "",
    ] as const,
  pagesWindowByNoteId: (noteId: string) => [...noteKeys.pages(), "window", noteId] as const,
  titleIndex: (noteId: string, userId: string, userEmail: string | undefined) =>
    [...noteKeys.all, "title-index", noteId, userId, userEmail ?? ""] as const,
  titleIndexByNoteId: (noteId: string) => [...noteKeys.all, "title-index", noteId] as const,
  members: () => [...noteKeys.all, "members"] as const,
  memberList: (noteId: string) => [...noteKeys.members(), noteId] as const,
};

type NoteWithAccess = { note: Note; access: NoteAccess } | null;

function parseTs(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function apiNoteToNote(item: {
  id: string;
  owner_id: string;
  title: string | null;
  visibility: string;
  edit_permission?: string;
  is_official?: boolean;
  is_default?: boolean;
  view_count?: number;
  show_tag_filter_bar?: boolean;
  default_filter_tags?: string[];
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}): Note {
  return {
    id: item.id,
    ownerUserId: item.owner_id,
    title: item.title ?? "",
    visibility: item.visibility as Note["visibility"],
    editPermission: (item.edit_permission as Note["editPermission"]) ?? "owner_only",
    isOfficial: item.is_official ?? false,
    isDefault: item.is_default ?? false,
    viewCount: item.view_count ?? 0,
    showTagFilterBar: item.show_tag_filter_bar ?? false,
    defaultFilterTags: Array.isArray(item.default_filter_tags) ? [...item.default_filter_tags] : [],
    createdAt: parseTs(item.created_at),
    updatedAt: parseTs(item.updated_at),
    isDeleted: item.is_deleted,
  };
}

function apiNoteToNoteSummary(item: NoteListItem): import("@/types/note").NoteSummary {
  const role =
    item.role === "owner"
      ? ("owner" as const)
      : item.role === "editor"
        ? ("editor" as const)
        : ("viewer" as const);
  return {
    ...apiNoteToNote(item),
    role,
    pageCount: item.page_count ?? 0,
    memberCount: item.member_count ?? 0,
  };
}

export function mapDiscoverItemToNoteSummary(
  item: DiscoverResponse["official"][0],
): import("@/types/note").NoteSummary {
  return {
    ...apiNoteToNote({ ...item, is_deleted: false }),
    role: "guest",
    pageCount: item.page_count ?? 0,
    memberCount: 0,
  };
}

function buildAccessFromApi(
  note: Note,
  currentUserRole: "owner" | "editor" | "viewer" | "guest",
  userId?: string,
): NoteAccess {
  const isOwner = currentUserRole === "owner";
  const isEditor = currentUserRole === "editor";
  const isViewer = currentUserRole === "viewer";
  const isGuest = currentUserRole === "guest";
  const canView = isOwner || isEditor || isViewer || isGuest;
  const canEdit = isOwner || isEditor;
  const canManageMembers = isOwner;
  const canDeletePage = (addedByUserId: string) => {
    if (isOwner) return true;
    if (isEditor && userId && addedByUserId === userId) return true;
    return false;
  };
  return {
    role: currentUserRole as NoteAccess["role"],
    visibility: note.visibility,
    editPermission: note.editPermission,
    canView,
    canEdit,
    canManageMembers,
    canDeletePage,
  };
}

interface ApiPageMetadataRow {
  id: string;
  owner_id: string;
  note_id: string;
  source_page_id: string | null;
  title: string | null;
  content_preview: string | null;
  thumbnail_url: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
}

function apiPageToPageSummary(p: ApiPageMetadataRow): PageSummary {
  return {
    id: p.id,
    ownerUserId: p.owner_id,
    // Issue #823 でデフォルトノートが導入され、ページは必ずいずれかのノートに
    // 所属するようになったため `note_id` は常に非 null（issue #825 で
    // フロント型も non-null に揃えた）。
    // After issue #823 every page belongs to exactly one note, so `note_id`
    // is always present (issue #825 also tightened the frontend type).
    noteId: p.note_id,
    title: p.title ?? "",
    contentPreview: p.content_preview ?? undefined,
    thumbnailUrl: p.thumbnail_url ?? undefined,
    sourceUrl: p.source_url ?? undefined,
    createdAt: parseTs(p.created_at),
    updatedAt: parseTs(p.updated_at),
    isDeleted: p.is_deleted,
  };
}

function apiPageToPage(p: ApiPageMetadataRow): Page {
  return {
    ...apiPageToPageSummary(p),
    content: "",
  };
}

function apiMemberToNoteMember(m: NoteMemberItem, noteId: string): NoteMember {
  const invitation = m.invitation
    ? {
        expiresAt: parseTs(m.invitation.expiresAt),
        lastEmailSentAt: m.invitation.lastEmailSentAt
          ? parseTs(m.invitation.lastEmailSentAt)
          : null,
        emailSendCount: m.invitation.emailSendCount,
      }
    : null;
  return {
    noteId,
    memberEmail: m.member_email,
    role: (m.role === "editor" ? "editor" : "viewer") as NoteMemberRole,
    status: m.status ?? "pending",
    invitedByUserId: m.invited_by_user_id,
    createdAt: parseTs(m.created_at),
    updatedAt: parseTs(m.updated_at),
    isDeleted: false,
    invitation,
  };
}

export function useNoteApi() {
  const { getToken, isSignedIn, userId, isLoaded } = useAuth();
  const { user } = useUser();
  const userEmail = user?.primaryEmailAddress?.emailAddress ?? undefined;

  const api = createApiClient({ getToken });

  return {
    api,
    userId: userId ?? "",
    userEmail,
    isSignedIn: isSignedIn ?? false,
    isLoaded: isLoaded ?? false,
  };
}

export function useNotes() {
  const { api, userId, userEmail, isLoaded, isSignedIn } = useNoteApi();

  const query = useQuery({
    queryKey: noteKeys.list(userId, userEmail),
    queryFn: async () => {
      const list = await api.getNotes();
      return list.map(apiNoteToNoteSummary);
    },
    enabled: isLoaded && isSignedIn,
    staleTime: 1000 * 60,
  });

  return {
    ...query,
    isLoading: query.isLoading || !isLoaded,
  };
}

export interface UseMyNoteOptions {
  enabled?: boolean;
}

export function useMyNote(options: UseMyNoteOptions = {}) {
  const { api, userId, isLoaded, isSignedIn } = useNoteApi();
  const shouldResolve = options.enabled ?? true;

  const query = useQuery({
    queryKey: noteKeys.myNote(userId),
    queryFn: () => api.getMyNote(),
    // 認証必須: 未ログインで叩くと 401 が返るため、サインイン後にのみ実行する。
    // Auth-only: the endpoint returns 401 for guests, so gate on `isSignedIn`.
    enabled: isLoaded && isSignedIn && shouldResolve,
    // ID は同一セッションでは変わらないため、再取得頻度を低く保つ。
    // The id is stable for the session, so keep refetches conservative.
    staleTime: 1000 * 60 * 5,
  });

  return query;
}

type UseNoteOptions = { allowRemote?: boolean };

/** 直近 ETag のキャッシュ。認証プリンシパルでキーを分ける(ロールが変わると ETag も変わる)。Map の挿入順で LRU 上限を設け、超えたら最古を捨てる。 */
const NOTE_ETAG_CACHE_MAX_ENTRIES = 64;
const noteEtagCache = new Map<string, string>();

function noteEtagKey(noteId: string, userId: string, userEmail: string | undefined): string {
  return `${noteId}:${userId}:${userEmail ?? ""}`;
}

function noteEtagCacheGet(key: string): string | undefined {
  const value = noteEtagCache.get(key);
  if (value === undefined) return undefined;
  noteEtagCache.delete(key);
  noteEtagCache.set(key, value);
  return value;
}

function noteEtagCacheSet(key: string, value: string): void {
  if (noteEtagCache.has(key)) noteEtagCache.delete(key);
  noteEtagCache.set(key, value);
  if (noteEtagCache.size > NOTE_ETAG_CACHE_MAX_ENTRIES) {
    const oldest = noteEtagCache.keys().next().value;
    if (oldest !== undefined) noteEtagCache.delete(oldest);
  }
}

export function __resetNoteEtagCacheForTesting(): void {
  noteEtagCache.clear();
}

function makeNoteQueryFn(
  noteId: string,
  api: ReturnType<typeof createApiClient>,
  userId: string,
  userEmail: string | undefined,
) {
  return async (ctx: QueryFunctionContext<readonly unknown[]>): Promise<GetNoteResponse> => {
    const etagKey = noteEtagKey(noteId, userId, userEmail);
    const ifNoneMatch = noteEtagCacheGet(etagKey);
    const result = await api.getNoteWithCache(noteId, { ifNoneMatch });

    if (result.notModified) {
      const cached = ctx.client.getQueryData<GetNoteResponse>(ctx.queryKey);
      if (cached) return cached;
      // 304 だがローカルキャッシュが消えている場合（タブ間で QueryCache が
      // 別、永続化されていない、等）はサーバ側 ETag だけ拾って再フェッチする。
      // 304 without a local cache (e.g. fresh tab, no persistence) — refetch
      // unconditionally to recover.
      const fresh = await api.getNoteWithCache(noteId);
      if (fresh.etag) noteEtagCacheSet(etagKey, fresh.etag);
      if (!fresh.data) {
        throw new Error("Server returned 304 twice without a cached body");
      }
      return fresh.data;
    }

    if (result.etag) noteEtagCacheSet(etagKey, result.etag);
    if (!result.data) {
      throw new Error("Unexpected null body on 200 response from /api/notes/:id");
    }
    return result.data;
  };
}

/** noteId をまたぐ遷移では前の結果を残すが、認証コンテキスト(userId / userEmail)が変わるときは前ユーザーのデータを見せないよう undefined を返す。 */
function notePlaceholderDataIfSamePrincipal(userId: string, userEmail: string | undefined) {
  const currentEmail = userEmail ?? "";
  return (
    previousData: GetNoteResponse | undefined,
    previousQuery?: { queryKey: readonly unknown[] },
  ): GetNoteResponse | undefined => {
    if (!previousData || !previousQuery) return undefined;
    const key = previousQuery.queryKey;
    // `noteKeys.detail(noteId, userId, userEmail)` produces
    // [..., noteId, userId, userEmail]; the principal lives in the last two
    // slots regardless of any future prefix changes.
    if (key.length < 2) return undefined;
    const prevUserId = key[key.length - 2];
    const prevUserEmail = key[key.length - 1];
    return prevUserId === userId && prevUserEmail === currentEmail ? previousData : undefined;
  };
}

export function useNote(noteId: string, _options?: UseNoteOptions) {
  const { api, userId, userEmail, isLoaded, isSignedIn } = useNoteApi();

  const query = useQuery({
    queryKey: noteKeys.detail(noteId, userId, userEmail),
    queryFn: makeNoteQueryFn(noteId, api, userId, userEmail),
    enabled: isLoaded && !!noteId,
    // 別ノートへ遷移しても前ノートのデータを残し、白画面を回避する。ただし
    // ログアウト・アカウント切替時に前ユーザーのデータを引き継がないよう、
    // `userId` / `userEmail` が同一の場合に限って placeholder を返す。
    //
    // Keep showing the previous note while fetching the next one to avoid the
    // blank loading state, gated on a matching auth principal so logout /
    // account switches do not carry the previous user's data forward.
    placeholderData: notePlaceholderDataIfSamePrincipal(userId, userEmail),
    select: (res): NoteWithAccess => {
      const note = apiNoteToNote(res);
      const access = buildAccessFromApi(note, res.current_user_role, userId);
      return { note, access };
    },
  });

  const noteWithAccess = query.data ?? null;

  return {
    note: noteWithAccess?.note ?? null,
    access: noteWithAccess?.access ?? null,
    source: isSignedIn ? ("local" as const) : ("remote" as const),
    isLoading: query.isLoading,
    error: query.error,
  };
}

export function usePublicNotes(sort: "updated" | "popular" = "updated", limit = 20, offset = 0) {
  const { api } = useNoteApi();
  return useQuery({
    queryKey: noteKeys.publicList(sort, limit, offset),
    queryFn: async (): Promise<DiscoverResponse> => {
      return api.getPublicNotes({ sort, limit, offset });
    },
    staleTime: 1000 * 60,
  });
}

export interface UseNoteTitleIndexOptions {
  enabled?: boolean;
}

export function useNoteTitleIndex(noteId: string, options: UseNoteTitleIndexOptions = {}) {
  const { api, userId, userEmail, isLoaded } = useNoteApi();
  const enabled = (options.enabled ?? true) && isLoaded && !!noteId;

  return useQuery({
    queryKey: noteKeys.titleIndex(noteId, userId, userEmail),
    queryFn: async (): Promise<NotePageTitle[]> => {
      const res = await api.getNotePageTitles(noteId);
      return res.items.map((p) => ({
        id: p.id,
        title: p.title,
        isDeleted: p.is_deleted,
        updatedAt: parseTs(p.updated_at),
      }));
    },
    enabled,
  });
}

/** サーバ側上限 `MAX_PAGES_LIMIT`(100)と揃える。 */
export const DEFAULT_INFINITE_NOTE_PAGES_SIZE = 50;

const DEFAULT_INFINITE_NOTE_PAGES_INCLUDE: ReadonlyArray<NotePageWindowInclude> = [
  "preview",
  "thumbnail",
];

export interface UseInfiniteNotePagesOptions {
  include?: ReadonlyArray<NotePageWindowInclude>;
  pageSize?: number;
  enabled?: boolean;
  tagFilter?: SelectedTags;
}

/** issue #823 以降ページオーナー = 追加者で、window レスポンスは added_by_user_id を返さないため、addedByUserId には owner_id を入れる。 */
function notePageWindowItemToSummary(p: NotePageWindowItem): NotePageSummary {
  return {
    id: p.id,
    ownerUserId: p.owner_id,
    noteId: p.note_id,
    title: p.title ?? "",
    contentPreview: p.content_preview ?? undefined,
    thumbnailUrl: p.thumbnail_url ?? undefined,
    sourceUrl: p.source_url ?? undefined,
    createdAt: parseTs(p.created_at),
    updatedAt: parseTs(p.updated_at),
    isDeleted: p.is_deleted,
    // issue #823 以降「ページを追加した人」 ≒ ページの owner。
    // After issue #823 the page owner is effectively the "adder", so reuse
    // `owner_id` to keep the `addedByUserId` slot populated for delete-guard UX.
    addedByUserId: p.owner_id,
  };
}

export function useInfiniteNotePages(noteId: string, options: UseInfiniteNotePagesOptions = {}) {
  const { api, userId, userEmail, isLoaded } = useNoteApi();
  const include = options.include ?? DEFAULT_INFINITE_NOTE_PAGES_INCLUDE;
  const pageSize = options.pageSize ?? DEFAULT_INFINITE_NOTE_PAGES_SIZE;
  const tagFilter: SelectedTags = options.tagFilter ?? { kind: "none-selected" };
  const enabled = (options.enabled ?? true) && isLoaded && !!noteId;

  const query = useInfiniteQuery<
    NotePageWindowResponse,
    Error,
    InfiniteData<NotePageWindowResponse, string | null>,
    readonly unknown[],
    string | null
  >({
    queryKey: noteKeys.pagesWindow(noteId, userId, userEmail, include, pageSize, tagFilter),
    queryFn: async (ctx): Promise<NotePageWindowResponse> => {
      const cursor = ctx.pageParam ?? null;
      return api.getNotePages(noteId, {
        cursor,
        limit: pageSize,
        include,
        tags: tagFilter,
      });
    },
    enabled,
    // 先頭リクエストは cursor 無し。サーバが `next_cursor: null` を返したら
    // `getNextPageParam` は `undefined` を返して infinite query が終端を認識する。
    // First request has no cursor; once the server returns `next_cursor: null`
    // we report `undefined` to mark the end of the list to React Query.
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  });

  // `select` を使わずに導出してメモ化する。`useInfiniteQuery` の `select` は
  // 各 page を変換するか、全体を変換するか型が複雑になりやすいので、
  // ここでは導出値だけ `useMemo` で計算する。
  // Derive the flattened summary list outside `select` to keep the generic
  // types simple; `useInfiniteQuery` re-runs the selector on every cache
  // update, so wrapping the work in `useMemo` keeps render churn bounded.
  const flattened = useMemo<NotePageSummary[]>(() => {
    if (!query.data) return [];
    const out: NotePageSummary[] = [];
    for (const window of query.data.pages) {
      for (const item of window.items) {
        out.push(notePageWindowItemToSummary(item));
      }
    }
    return out;
  }, [query.data]);

  return {
    pages: flattened,
    rawPages: query.data?.pages ?? [],
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
    error: query.error,
  };
}

/** ノート所属チェックはサーバ側で行う。noteId は、別ノートへ移動済みのページを誤って表示しないためのクライアント側ガードで、不一致なら null を返す。 */
export function useNotePage(
  noteId: string,
  pageId: string,
  _source?: "local" | "remote",
  enabled: boolean = true,
) {
  // coderabbitai review on PR #868: `GET /api/pages/:pageId` は Phase 6 で
  // `authOptional` + `getNoteRole` に切り替わっているため、未ログインの
  // guest でも公開 / unlisted ノートのページを読める。hook 側で `isSignedIn`
  // を `enabled` に混ぜると、せっかくサーバが許可した経路をクライアントが
  // 自分で塞いでしまう。サインインゲートを外し、`getNoteRole` がサーバ側で
  // 唯一の権限判定であるという契約に揃える。
  //
  // PR #868 review (coderabbitai): `GET /api/pages/:pageId` is `authOptional`
  // + `getNoteRole` since Phase 6, so guests can read pages on public /
  // unlisted notes. Gating the hook on `isSignedIn` would slam shut a route
  // the server explicitly opens; drop it and let `getNoteRole` remain the
  // single source of permission truth.
  const { api, isLoaded } = useNoteApi();

  return useQuery({
    queryKey: noteKeys.page(noteId, pageId),
    queryFn: async (): Promise<Page | null> => {
      const p = (await api.getPage(pageId)) as ApiPageMetadataRow | null;
      if (!p) return null;
      // 旧経路 (`api.getNote(noteId).pages.find(...)`) は noteId 越境を物理的に
      // 弾けたので、新経路でも同等のセーフティを残す。サーバ側の access check
      // は通っても、URL の `noteId` と実際の `pages.note_id` が食い違うのは
      // ページ移動後の古い URL を踏んだケース。`null` を返してビューを
      // "page not found" にフォールバックさせる。
      //
      // The previous `pages.find(...)` path implicitly enforced "page must
      // belong to this note id". Preserve that guard explicitly here: a stale
      // URL that survived a cross-note move would still pass server access
      // (the user sees the page in its new note), but the consumer expects a
      // page belonging to *this* note id. Return `null` so the caller falls
      // back to its "not found" branch instead of rendering a mismatched page.
      if (p.note_id !== noteId) return null;
      return apiPageToPage(p);
    },
    enabled: enabled && isLoaded && !!noteId && !!pageId,
  });
}

export function useNoteMembers(noteId: string, enabled: boolean = true) {
  const { api, isLoaded, isSignedIn } = useNoteApi();

  return useQuery({
    queryKey: noteKeys.memberList(noteId),
    queryFn: async (): Promise<NoteMember[]> => {
      const list = await api.getNoteMembers(noteId);
      return list.map((m) => apiMemberToNoteMember(m, noteId));
    },
    enabled: enabled && isLoaded && isSignedIn && !!noteId,
  });
}

export function useCreateNote() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      title,
      visibility,
      editPermission,
    }: {
      title: string;
      visibility: Note["visibility"];
      editPermission?: Note["editPermission"];
    }) => {
      const created = await api.createNote({
        title,
        visibility,
        edit_permission: editPermission,
      });
      return apiNoteToNote(created);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: noteKeys.all });
    },
  });
}

export function useUpdateNote() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      noteId,
      updates,
    }: {
      noteId: string;
      updates: Partial<
        Pick<
          Note,
          "title" | "visibility" | "editPermission" | "showTagFilterBar" | "defaultFilterTags"
        >
      >;
    }) => {
      await api.updateNote(noteId, {
        title: updates.title,
        visibility: updates.visibility,
        edit_permission: updates.editPermission,
        show_tag_filter_bar: updates.showTagFilterBar,
        default_filter_tags: updates.defaultFilterTags,
      });
      return { noteId, updates };
    },
    onSuccess: ({ noteId, updates }) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.all });
      if (updates.visibility === "private") {
        queryClient.invalidateQueries({ queryKey: noteKeys.memberList(noteId) });
      }
    },
  });
}

export function useDeleteNote() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (noteId: string) => {
      await api.deleteNote(noteId);
      return noteId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: noteKeys.all });
    },
  });
}

export function useAddPageToNote() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      noteId,
      pageId,
      title,
    }: {
      noteId: string;
      pageId?: string;
      title?: string;
    }) => {
      await api.addNotePage(noteId, { pageId, title });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.detailsByNoteId(variables.noteId) });
      queryClient.invalidateQueries({ queryKey: noteKeys.details() });
      // issue #860 Phase 3: 新規ページは window の先頭に来るので、すべての
      // include / pageSize 組合せをまとめて再フェッチさせる。
      // Issue #860 Phase 3: invalidate every windowed cache for this note so
      // the newly created page shows up at the top regardless of include /
      // pageSize variant.
      queryClient.invalidateQueries({ queryKey: noteKeys.pagesWindowByNoteId(variables.noteId) });
    },
  });
}

export function useRemovePageFromNote() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, pageId }: { noteId: string; pageId: string }) => {
      await api.removeNotePage(noteId, pageId);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.detailsByNoteId(variables.noteId) });
      queryClient.invalidateQueries({ queryKey: noteKeys.details() });
      // issue #860 Phase 3: 削除後の window を再フェッチする。
      // Issue #860 Phase 3: refresh the windowed infinite cache after deletion.
      queryClient.invalidateQueries({ queryKey: noteKeys.pagesWindowByNoteId(variables.noteId) });
    },
  });
}

export function useAddNoteMember() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      noteId,
      memberEmail,
      role,
    }: {
      noteId: string;
      memberEmail: string;
      role: NoteMemberRole;
    }) => {
      await api.addNoteMember(noteId, { member_email: memberEmail, role });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.memberList(variables.noteId) });
      queryClient.invalidateQueries({ queryKey: noteKeys.details() });
    },
  });
}

export function useUpdateNoteMemberRole() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      noteId,
      memberEmail,
      role,
    }: {
      noteId: string;
      memberEmail: string;
      role: NoteMemberRole;
    }) => {
      await api.updateNoteMember(noteId, memberEmail, { role });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.memberList(variables.noteId) });
      queryClient.invalidateQueries({ queryKey: noteKeys.details() });
    },
  });
}

export function useRemoveNoteMember() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, memberEmail }: { noteId: string; memberEmail: string }) => {
      await api.removeNoteMember(noteId, memberEmail);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.memberList(variables.noteId) });
      queryClient.invalidateQueries({ queryKey: noteKeys.details() });
    },
  });
}

export function useResendInvitation() {
  const { api } = useNoteApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, memberEmail }: { noteId: string; memberEmail: string }) => {
      return api.resendInvitation(noteId, memberEmail);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: noteKeys.memberList(variables.noteId) });
    },
  });
}
