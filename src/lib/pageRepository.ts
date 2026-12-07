import type { Page, PageSummary, Link, GhostLink, LinkType } from "@/types/page";

export interface CreatePageOptions {
  sourceUrl?: string | null;
  thumbnailUrl?: string | null;
  thumbnailObjectId?: string | null;
}

/**
 * `thumbnail_objects.id`(`/api/thumbnail/commit` で保存したサムネイル)。
 * ページ削除時に DELETE /api/pages/:id が S3 オブジェクトと DB 行を GC するのに使う。
 */
export interface IPageRepository {
  createPage(
    userId: string,
    title?: string,
    content?: string,
    options?: CreatePageOptions,
  ): Promise<Page>;
  getPage(userId: string, pageId: string): Promise<Page | null>;
  getPages(userId: string): Promise<Page[]>;
  getPagesSummary(userId: string): Promise<PageSummary[]>;
  getPagesByIds(userId: string, pageIds: string[]): Promise<Page[]>;
  getPageByTitle(userId: string, title: string): Promise<Page | null>;
  checkDuplicateTitle(userId: string, title: string, excludePageId?: string): Promise<Page | null>;
  updatePage(
    userId: string,
    pageId: string,
    updates: Partial<Pick<Page, "title" | "content" | "thumbnailUrl" | "sourceUrl">>,
  ): Promise<void>;
  deletePage(userId: string, pageId: string): Promise<void>;
  searchPages(userId: string, query: string): Promise<Page[]>;
  addLink(sourceId: string, targetId: string, linkType?: LinkType): Promise<void>;
  removeLink(sourceId: string, targetId: string, linkType?: LinkType): Promise<void>;
  getOutgoingLinks(pageId: string, linkType?: LinkType): Promise<string[]>;
  getBacklinks(pageId: string, linkType?: LinkType): Promise<string[]>;
  getLinks(userId: string): Promise<Link[]>;
  addGhostLink(linkText: string, sourcePageId: string, linkType?: LinkType): Promise<void>;
  removeGhostLink(linkText: string, sourcePageId: string, linkType?: LinkType): Promise<void>;
  getGhostLinkSources(linkText: string, linkType?: LinkType): Promise<string[]>;
  getGhostLinks(userId: string): Promise<GhostLink[]>;
  getGhostLinksBySourcePage(sourcePageId: string, linkType?: LinkType): Promise<string[]>;
  promoteGhostLink(userId: string, linkText: string): Promise<Page | null>;
}

/** 省略時の `linkType` は `'wiki'`(issue #725 Phase 1 以前の呼び出し元との互換)。 */
export interface PageRepositoryOptions {
  onMutate?: () => void | Promise<void>;
}
