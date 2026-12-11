export type NoteRole = "owner" | "editor" | "viewer";

export type NoteVisibility = "private" | "unlisted" | "public";

export interface PageListItem {
  id: string;
  title: string;
  preview: string;
  updatedAt: number;
  /** 旧キャッシュとローカル作成ページでは省略されることがある。 */
  pinned?: boolean;
  thumbnailUrl?: string | null;
}

export interface PageCard extends PageListItem {
  pinned: boolean;
  thumbnailUrl: string | null;
}

export interface PageListResponse {
  items: PageListItem[];
  nextCursor: string | null;
  total: number;
  role: NoteRole;
}

export interface PageDetail extends PageListItem {
  noteId: string;
  role: NoteRole;
}

export interface SearchResponse {
  items: PageListItem[];
  recentOnly: boolean;
}

export interface NoteSummary {
  id: string;
  title: string;
  role: NoteRole;
  visibility: NoteVisibility;
  pageCount: number;
  isDefault: boolean;
  color: number | null;
  ownerName: string;
}

export interface NoteListResponse {
  items: NoteSummary[];
}

export interface MemberListResponse {
  items: { userId: string; name: string; email: string; role: NoteRole }[];
}

export interface TagListResponse {
  items: { tag: string; key: string; count: number }[];
}

export interface ConnectionsResponse {
  outgoing: { title: string; pageId: string }[];
  backlinks: PageCard[];
  groups: { bridge: { title: string; pageId: string | null }; pages: PageCard[] }[];
  missing: { title: string; usedBy: number }[];
}
