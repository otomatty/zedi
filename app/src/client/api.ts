import type {
  ConnectionsResponse,
  MemberListResponse,
  NoteListResponse,
  NoteSummary,
  NoteVisibility,
  PageCard,
  PageDetail,
  PageListResponse,
  SearchResponse,
  TagListResponse,
} from "../shared/types";
import type { Me } from "./lib/session";

/** Non-2xx API response. */
export class ApiError extends Error {
  /** Keeps the HTTP status so callers can tell "not found" from other failures. */
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`${status} ${url}`);
  }
}

async function checkedFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) throw new ApiError(res.status, url);
  return res;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  return (await checkedFetch(url, init)).json() as Promise<T>;
}

async function write(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: object,
): Promise<void> {
  await checkedFetch(url, {
    method,
    ...(body && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

/**
 * Current user and default note; null when signed out, `"secondFactor"` when the session has
 * passed only Google.
 * ログイン中のユーザーと既定ノート。未ログインなら null、2 段階目の前なら `"secondFactor"`。
 */
export async function fetchMe(): Promise<Me | null | "secondFactor"> {
  const res = await fetch("/api/me");
  if (res.status === 401) return null;
  if (res.status === 403) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (body?.error === "second_factor_required") return "secondFactor";
  }
  if (!res.ok) throw new ApiError(res.status, "/api/me");
  return (await res.json()) as Me;
}

/** Readable note metadata. / 閲覧できるノートの情報。 */
export type NoteDetail = Pick<NoteSummary, "id" | "title" | "role" | "visibility">;

type MemberRole = "editor" | "viewer";

const noteUrl = (id: string) => `/api/notes/${encodeURIComponent(id)}`;
const memberUrl = (noteId: string, userId: string) =>
  `${noteUrl(noteId)}/members/${encodeURIComponent(userId)}`;
const pageUrl = (id: string) => `/api/pages/${encodeURIComponent(id)}`;

/** Notes the caller owns or has joined. / 所有・参加しているノート。 */
export const fetchNotes = (): Promise<NoteListResponse> => request<NoteListResponse>("/api/notes");

/** Reads the note, including visibility and role. / 公開範囲と権限を含むノート情報を読む。 */
export const fetchNote = (id: string): Promise<NoteDetail> => request<NoteDetail>(noteUrl(id));

/** Changes the note's visibility. / ノートの公開範囲を変更する。 */
export const setNoteVisibility = (id: string, visibility: NoteVisibility): Promise<void> =>
  write(noteUrl(id), "PATCH", { visibility });

/** Lists the note's members, including the owner. / オーナーを含むノートのメンバーを読む。 */
export const fetchMembers = (id: string): Promise<MemberListResponse> =>
  request<MemberListResponse>(`${noteUrl(id)}/members`);

/** Adds or updates a member by email. / メールアドレスでメンバーを招待・更新する。 */
export const inviteMember = (id: string, email: string, role: MemberRole): Promise<void> =>
  write(`${noteUrl(id)}/members`, "POST", { email, role });

/** Changes a member's role. / メンバーの権限を変更する。 */
export const updateMember = (id: string, userId: string, role: MemberRole): Promise<void> =>
  write(memberUrl(id, userId), "PATCH", { role });

/** Removes a member. / メンバーを外す。 */
export const removeMember = (id: string, userId: string): Promise<void> =>
  write(memberUrl(id, userId), "DELETE");

/** Lists a note's tags with page counts. / ノートのタグとページ数を読む。 */
export const fetchTags = (id: string): Promise<TagListResponse> =>
  request<TagListResponse>(`${noteUrl(id)}/tags`);

/** Lists the note's pinned pages. / ピン留めしたページを読む。 */
export const fetchPinnedPages = (id: string): Promise<{ items: PageCard[] }> =>
  request<{ items: PageCard[] }>(`${noteUrl(id)}/pinned`);

/** One keyset page, optionally filtered by tag. / タグで絞り込めるページ一覧を 100 件ずつ読む。 */
export const fetchPageList = (
  noteId: string,
  cursor: string | null,
  tag?: string,
): Promise<PageListResponse> => {
  const params = new URLSearchParams({ limit: "100" });
  if (cursor) params.set("cursor", cursor);
  if (tag) params.set("tag", tag);
  return request<PageListResponse>(`${noteUrl(noteId)}/pages?${params}`);
};

/** Changes the page's pinned state. / ページのピン留めを変更する。 */
export const setPagePinned = (id: string, pinned: boolean): Promise<void> =>
  write(pageUrl(id), "PATCH", { pinned });

/** Reads groups of pages related by wiki links. / Wiki リンクでつながるページを読む。 */
export const fetchConnections = (id: string): Promise<ConnectionsResponse> =>
  request<ConnectionsResponse>(`${pageUrl(id)}/connections`);

/** A page and the caller's role. */
export const fetchPage = (id: string): Promise<PageDetail> => request<PageDetail>(pageUrl(id));

/** Full-text search across every note the user can access. */
export const searchPages = (q: string): Promise<SearchResponse> =>
  request<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`);

/**
 * Creates a page in a note under a client-generated id (safe to retry) and returns the id.
 * クライアント生成 id でページを作る（再送しても 1 件だけ作られる）。
 */
export const createPage = (noteId: string, title: string, id: string): Promise<{ id: string }> =>
  request<{ id: string }>(`${noteUrl(noteId)}/pages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, title }),
  });
