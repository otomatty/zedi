/** Role of a user within a note. */
export type NoteRole = "owner" | "editor" | "viewer";

/** Who can read a note. / ノートを閲覧できる範囲。 */
export type NoteVisibility = "private" | "unlisted" | "public";

/**
 * Page row returned by the list and search APIs.
 * 一覧・検索 API が返すページ行。
 */
export interface PageListItem {
  id: string;
  title: string;
  preview: string;
  updatedAt: number;
  /** Older cached and locally created pages may omit card metadata. / 旧キャッシュとローカル作成ページでは省略されることがある。 */
  pinned?: boolean;
  thumbnailUrl?: string | null;
}

/** Card fields always returned by the Worker. / Worker が必ず返すカード項目。 */
export interface PageCard extends PageListItem {
  pinned: boolean;
  thumbnailUrl: string | null;
}

/** `GET /api/notes/:noteId/pages` (keyset paginated). */
export interface PageListResponse {
  items: PageListItem[];
  nextCursor: string | null;
  total: number;
  role: NoteRole;
}

/** `GET /api/pages/:id`: a page plus the caller's role in its note. */
export interface PageDetail extends PageListItem {
  noteId: string;
  role: NoteRole;
}

/** `GET /api/search`. */
export interface SearchResponse {
  items: PageListItem[];
}

/** A note the caller owns or has joined. / 所有または参加しているノート。 */
export interface NoteSummary {
  id: string;
  title: string;
  role: NoteRole;
  visibility: NoteVisibility;
  pageCount: number;
  isDefault: boolean;
  ownerName: string;
}

/** `GET /api/notes`. */
export interface NoteListResponse {
  items: NoteSummary[];
}

/** `GET /api/notes/:noteId/members`. */
export interface MemberListResponse {
  items: { userId: string; name: string; email: string; role: NoteRole }[];
}

/** `GET /api/notes/:noteId/tags`. */
export interface TagListResponse {
  items: { tag: string; key: string; count: number }[];
}

/** `GET /api/pages/:id/connections`. */
export interface ConnectionsResponse {
  backlinks: PageCard[];
  groups: { bridge: { title: string; pageId: string | null }; pages: PageCard[] }[];
  missing: { title: string; usedBy: number }[];
}
