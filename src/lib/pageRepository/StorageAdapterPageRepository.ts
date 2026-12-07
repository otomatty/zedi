/** ゲストのローカル作成は Issue #1020 で廃止した。削除だけ `LOCAL_USER_ID` で分岐する(ゲストの削除はローカル完結で API を呼ばない)。 */

import type { StorageAdapter } from "@/lib/storageAdapter/StorageAdapter";
import type { PageMetadata } from "@/lib/storageAdapter/types";
import type { ApiClient } from "@/lib/api/apiClient";
import type { SyncPageItem } from "@/lib/api/types";
import type { Page, PageSummary, Link, GhostLink, LinkType } from "@/types/page";
import type { CreatePageOptions } from "@/lib/pageRepository";
import { getPageListPreview, extractPlainText } from "@/lib/contentUtils";

const LOCAL_USER_ID = "local-user";

/** `sync/syncWithApi.ts` の `syncPageToMetadata` とは用途が違う(こちらは作成直後の write-through)ため別に持つ。 */
function syncPageItemToMetadata(row: SyncPageItem): PageMetadata {
  return {
    id: row.id,
    ownerId: row.owner_id,
    noteId: row.note_id,
    sourcePageId: row.source_page_id ?? null,
    title: row.title ?? null,
    contentPreview: row.content_preview ?? null,
    thumbnailUrl: row.thumbnail_url ?? null,
    sourceUrl: row.source_url ?? null,
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
    isDeleted: row.is_deleted === true,
  };
}

function metadataToPage(m: PageMetadata): Page {
  return {
    id: m.id,
    ownerUserId: m.ownerId,
    noteId: m.noteId,
    title: m.title ?? "",
    content: "", // Y.Doc; load via adapter.getYDocState or API
    contentPreview: m.contentPreview ?? undefined,
    thumbnailUrl: m.thumbnailUrl ?? undefined,
    sourceUrl: m.sourceUrl ?? undefined,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    isDeleted: m.isDeleted,
  };
}

function metadataToPageSummary(m: PageMetadata): PageSummary {
  return {
    id: m.id,
    ownerUserId: m.ownerId,
    noteId: m.noteId,
    title: m.title ?? "",
    contentPreview: m.contentPreview ?? undefined,
    thumbnailUrl: m.thumbnailUrl ?? undefined,
    sourceUrl: m.sourceUrl ?? undefined,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    isDeleted: m.isDeleted,
  };
}

export class StorageAdapterPageRepository {
  constructor(
    private adapter: StorageAdapter,
    private api: ApiClient,
  ) {}

  /** 未認証で呼ぶと API 側で 401 になる(ゲストのローカル作成は Issue #1020 で廃止)。 */
  async createPage(
    _userId: string,
    title: string = "",
    content: string = "",
    options?: CreatePageOptions,
  ): Promise<Page> {
    return this.createPageRemote(title, content, options);
  }

  private async createPageRemote(
    title: string,
    content: string,
    options?: CreatePageOptions,
  ): Promise<Page> {
    const contentPreview = getPageListPreview(content);
    const created = await this.api.createPage({
      title: title || undefined,
      content_preview: contentPreview || undefined,
      source_url: options?.sourceUrl ?? undefined,
      thumbnail_url: options?.thumbnailUrl ?? undefined,
      thumbnail_object_id: options?.thumbnailObjectId ?? undefined,
    });
    const meta = syncPageItemToMetadata(created);
    await this.adapter.upsertPage(meta);
    return metadataToPage(meta);
  }

  async getPage(_userId: string, pageId: string): Promise<Page | null> {
    const m = await this.adapter.getPage(pageId);
    return m ? metadataToPage(m) : null;
  }

  async getPages(_userId: string): Promise<Page[]> {
    const list = await this.adapter.getAllPages();
    return list.map(metadataToPage);
  }

  async getPagesSummary(_userId: string): Promise<PageSummary[]> {
    const list = await this.adapter.getAllPages();
    return list.map(metadataToPageSummary);
  }

  async getPagesByIds(_userId: string, pageIds: string[]): Promise<Page[]> {
    if (pageIds.length === 0) return [];
    const list = await this.adapter.getAllPages();
    const idSet = new Set(pageIds);
    return list.filter((m) => idSet.has(m.id)).map(metadataToPage);
  }

  async getPageByTitle(_userId: string, title: string): Promise<Page | null> {
    const trimmed = title.trim();
    if (!trimmed) return null;
    const list = await this.adapter.getAllPages();
    const m = list.find((p) => (p.title ?? "").trim() === trimmed);
    return m ? metadataToPage(m) : null;
  }

  async checkDuplicateTitle(
    _userId: string,
    title: string,
    excludePageId?: string,
  ): Promise<Page | null> {
    const trimmed = title.trim();
    if (!trimmed) return null;
    const list = await this.adapter.getAllPages();
    const m = list.find(
      (p) => (p.title ?? "").trim() === trimmed && (!excludePageId || p.id !== excludePageId),
    );
    return m ? metadataToPage(m) : null;
  }

  async updatePage(
    _userId: string,
    pageId: string,
    updates: Partial<Pick<Page, "title" | "content" | "thumbnailUrl" | "sourceUrl">>,
  ): Promise<void> {
    const existing = await this.adapter.getPage(pageId);
    if (!existing) return;
    // issue #768 safety net: 論理削除済みページに対する update は no-op。
    // 現在の `adapter.getPage` は `isDeleted: true` を null として返すので
    // 上の早期 return で実質カバーされているが、将来 `getPage` が tombstone も
    // 返す仕様に変わったときに削除済み行を復活させないための明示ガード。
    //
    // issue #768 safety net: skip updates targeting a soft-deleted page.
    // Today `adapter.getPage` already filters out `isDeleted: true` rows so
    // the early return above covers it, but this explicit guard keeps the
    // contract intact if `getPage` ever starts surfacing tombstones.
    if (existing.isDeleted) return;
    const now = Date.now();
    const meta: PageMetadata = {
      ...existing,
      title: updates.title !== undefined ? updates.title : existing.title,
      contentPreview:
        updates.content !== undefined
          ? getPageListPreview(updates.content)
          : existing.contentPreview,
      thumbnailUrl:
        updates.thumbnailUrl !== undefined ? updates.thumbnailUrl : existing.thumbnailUrl,
      sourceUrl: updates.sourceUrl !== undefined ? updates.sourceUrl : existing.sourceUrl,
      updatedAt: now,
    };
    await this.adapter.upsertPage(meta);
    // タイトルまたはコンテンツが変更された場合、検索インデックスを更新
    if (updates.title !== undefined || updates.content !== undefined) {
      const titleText = meta.title ?? "";
      const contentText = updates.content ? extractPlainText(updates.content) : "";
      const searchText = [titleText, contentText].filter(Boolean).join(" ");
      await this.adapter.updateSearchIndex(pageId, searchText);
    }
  }

  async deletePage(userId: string, pageId: string): Promise<void> {
    await this.adapter.deletePage(pageId);
    if (userId !== LOCAL_USER_ID) {
      await this.api.deletePage(pageId);
    }
  }

  async searchPages(_userId: string, query: string): Promise<Page[]> {
    const results = await this.adapter.searchPages(query);
    const pages: Page[] = [];
    for (const r of results) {
      const m = await this.adapter.getPage(r.pageId);
      if (m) pages.push(metadataToPage(m));
    }
    return pages;
  }

  async addLink(sourceId: string, targetId: string, linkType: LinkType = "wiki"): Promise<void> {
    const links = await this.adapter.getLinks(sourceId, linkType);
    const now = Date.now();
    if (links.some((l) => l.targetId === targetId)) return;
    await this.adapter.saveLinks(
      sourceId,
      [...links, { sourceId, targetId, linkType, createdAt: now }],
      linkType,
    );
  }

  async removeLink(sourceId: string, targetId: string, linkType: LinkType = "wiki"): Promise<void> {
    const links = await this.adapter.getLinks(sourceId, linkType);
    await this.adapter.saveLinks(
      sourceId,
      links.filter((l) => l.targetId !== targetId),
      linkType,
    );
  }

  async getOutgoingLinks(pageId: string, linkType: LinkType = "wiki"): Promise<string[]> {
    const links = await this.adapter.getLinks(pageId, linkType);
    return links.map((l) => l.targetId);
  }

  async getBacklinks(pageId: string, linkType: LinkType = "wiki"): Promise<string[]> {
    const links = await this.adapter.getBacklinks(pageId, linkType);
    return links.map((l) => l.sourceId);
  }

  async getLinks(_userId: string): Promise<Link[]> {
    const pages = await this.adapter.getAllPages();
    const all: Link[] = [];
    for (const p of pages) {
      const links = await this.adapter.getLinks(p.id);
      all.push(...links);
    }
    return all;
  }

  async addGhostLink(
    linkText: string,
    sourcePageId: string,
    linkType: LinkType = "wiki",
  ): Promise<void> {
    const ghosts = await this.adapter.getGhostLinks(sourcePageId, linkType);
    const now = Date.now();
    if (ghosts.some((g) => g.linkText === linkText)) return;
    await this.adapter.saveGhostLinks(
      sourcePageId,
      [...ghosts, { linkText, sourcePageId, linkType, createdAt: now }],
      linkType,
    );
  }

  async removeGhostLink(
    linkText: string,
    sourcePageId: string,
    linkType: LinkType = "wiki",
  ): Promise<void> {
    const ghosts = await this.adapter.getGhostLinks(sourcePageId, linkType);
    await this.adapter.saveGhostLinks(
      sourcePageId,
      ghosts.filter((g) => g.linkText !== linkText),
      linkType,
    );
  }

  async getGhostLinkSources(linkText: string, linkType: LinkType = "wiki"): Promise<string[]> {
    const pages = await this.adapter.getAllPages();
    const sources: string[] = [];
    for (const p of pages) {
      const ghosts = await this.adapter.getGhostLinks(p.id, linkType);
      if (ghosts.some((g) => g.linkText === linkText)) sources.push(p.id);
    }
    return sources;
  }

  async getGhostLinks(_userId: string): Promise<GhostLink[]> {
    const pages = await this.adapter.getAllPages();
    const all: GhostLink[] = [];
    for (const p of pages) {
      const ghosts = await this.adapter.getGhostLinks(p.id);
      all.push(...ghosts);
    }
    return all;
  }

  async getGhostLinksBySourcePage(
    sourcePageId: string,
    linkType: LinkType = "wiki",
  ): Promise<string[]> {
    const ghosts = await this.adapter.getGhostLinks(sourcePageId, linkType);
    return ghosts.map((g) => g.linkText);
  }

  /** タグ種別のゴーストは昇格させない(通常のタグ同期で扱う)。 */
  async promoteGhostLink(userId: string, linkText: string): Promise<Page | null> {
    const sources = await this.getGhostLinkSources(linkText, "wiki");
    if (sources.length < 2) return null;
    const newPage = await this.createPage(userId, linkText, "");
    for (const sourceId of sources) {
      await this.addLink(sourceId, newPage.id, "wiki");
      await this.removeGhostLink(linkText, sourceId, "wiki");
    }
    return newPage;
  }
}
