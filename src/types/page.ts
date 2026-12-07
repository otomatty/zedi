export interface Page {
  id: string;
  ownerUserId: string;
  /** 全ページはちょうど 1 つのノートに属する（non-null）。 */
  noteId: string;
  title: string;
  content: string; // Tiptap JSON stringified
  contentPreview?: string;
  thumbnailUrl?: string;
  sourceUrl?: string;
  createdAt: number;
  updatedAt: number;
  isDeleted: boolean;
}

export interface PageSummary {
  id: string;
  ownerUserId: string;
  noteId: string;
  title: string;
  contentPreview?: string;
  thumbnailUrl?: string;
  sourceUrl?: string;
  createdAt: number;
  updatedAt: number;
  isDeleted: boolean;
}

export type LinkType = "wiki" | "tag";

export const LINK_TYPES: readonly LinkType[] = ["wiki", "tag"] as const;

export interface Link {
  sourceId: string;
  targetId: string;
  /** 未指定の旧コードパスは `'wiki'` として扱う。 */
  linkType: LinkType;
  createdAt: number;
}

export interface GhostLink {
  linkText: string;
  sourcePageId: string;
  linkType: LinkType;
  createdAt: number;
}

export interface PageWithLinks extends Page {
  outgoingLinks: string[]; // Page IDs
  incomingLinks: string[]; // Page IDs (backlinks)
}

export type DateGroup = {
  date: string; // YYYY-MM-DD
  label: string; // "今日", "昨日", "12月15日（日）"
  pages: Page[];
};
