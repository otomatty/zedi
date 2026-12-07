/** ID は UUID。タイムスタンプはミリ秒の number。 */

export interface PageMetadata {
  id: string;
  ownerId: string;
  /** Web の IndexedDB が保持するのはデフォルトノート配下のページのみ。旧個人ページ（`null`）の行は同期時にデフォルトノートへ付け替える（Issue #823 / #1020）。 */
  noteId: string;
  sourcePageId: string | null;
  title: string | null;
  contentPreview: string | null;
  thumbnailUrl: string | null;
  sourceUrl: string | null;
  createdAt: number;
  updatedAt: number;
  isDeleted: boolean;
}

/** サーバ側 `link_type` カラムに対応する。`'tag'` は issue #725 で追加された。 */
export type LinkType = "wiki" | "tag";

export interface Link {
  sourceId: string;
  targetId: string;
  linkType: LinkType;
  createdAt: number;
}

export interface GhostLink {
  linkText: string;
  sourcePageId: string;
  linkType: LinkType;
  createdAt: number;
  originalTargetPageId?: string | null;
  originalNoteId?: string | null;
}

export interface SearchResult {
  pageId: string;
  title: string | null;
  snippet?: string;
}
