import type { IPageRepository } from "@/lib/pageRepository";
import type { PageSummary, LinkType } from "@/types/page";

export interface WikiLinkForSync {
  title: string;
  exists?: boolean;
}

export interface SyncLinksOptions {
  /** `null` ならローカル（デフォルトノート）スコープで `repo.getPagesSummary()` を解決候補にする。文字列なら `notePages` だけを使う。 */
  pageNoteId?: string | null;
  /** IndexedDB にはノート配下のページが入らないため、呼び出し側が API から取得して渡す。省略すると全 WikiLink がゴーストリンクになる。 */
  notePages?: Array<Pick<PageSummary, "id" | "title">>;
  /** 指定種別のバケットだけを読み書きし、他種別のエッジには触れない（issue #725）。 */
  linkType?: LinkType;
}

export async function syncLinksWithRepo(
  repo: IPageRepository,
  userId: string,
  sourcePageId: string,
  wikiLinks: WikiLinkForSync[],
  options: SyncLinksOptions = {},
): Promise<void> {
  // `pageNoteId` は `null` / 文字列の 2 値契約。`pageNoteId ? ... : ...` は
  // 空文字列 ("") の場合もローカルスコープに倒れるため、明示的に `!== null` で
  // 判別する。`null` ならローカル (`repo.getPagesSummary`)、文字列なら
  // `options.notePages` を使う。
  //
  // `pageNoteId` is a null | string contract. Using truthiness would treat
  // an empty string as local scope; compare to `null` explicitly so the
  // scope switch follows the documented contract.
  const pageNoteId = options.pageNoteId ?? null;
  // issue #725 Phase 1: `linkType` 省略時は `'wiki'`（既存の WikiLink 同期）。
  // `'tag'` を渡すとタグエッジバケットのみを同期し、他種別のエッジには触れない。
  // Default `linkType` to `'wiki'` (issue #725 Phase 1); `'tag'` scopes sync
  // to the tag bucket only, leaving wiki edges intact.
  const linkType: LinkType = options.linkType ?? "wiki";
  const candidateSource: Array<Pick<PageSummary, "id" | "title">> =
    pageNoteId !== null ? (options.notePages ?? []) : await repo.getPagesSummary(userId);

  const pageTitleToId = new Map(candidateSource.map((p) => [p.title.toLowerCase().trim(), p.id]));
  const idToNormalizedTitle = new Map(
    candidateSource.map((p) => [p.id, p.title.toLowerCase().trim()]),
  );
  const currentNormalizedTitles = new Set(wikiLinks.map((l) => l.title.toLowerCase().trim()));

  // Delta: remove links that are no longer in content.
  // 候補ソースにマッピングが無い `targetId` は「現在のスコープから外れた」
  // リンクとして古いエッジを削除する。`idToNormalizedTitle` が空（ノート
  // スコープで `notePages` 未提供など）でも古い links を残さないようにする。
  //
  // If the candidate source does not know the `targetId`, the link is out of
  // the current scope: remove the stale edge so we do not accumulate dangling
  // graph entries when `notePages` is empty.
  const [oldOutgoingTargetIds, oldGhostTexts] = await Promise.all([
    repo.getOutgoingLinks(sourcePageId, linkType),
    repo.getGhostLinksBySourcePage(sourcePageId, linkType),
  ]);
  for (const targetId of oldOutgoingTargetIds) {
    const norm = idToNormalizedTitle.get(targetId);
    if (norm === undefined || !currentNormalizedTitles.has(norm)) {
      await repo.removeLink(sourcePageId, targetId, linkType);
    }
  }
  for (const linkText of oldGhostTexts) {
    const norm = linkText.toLowerCase().trim();
    if (!currentNormalizedTitles.has(norm)) {
      await repo.removeGhostLink(linkText, sourcePageId, linkType);
    }
  }

  // Add/update: current content's links
  for (const link of wikiLinks) {
    const normalizedTitle = link.title.toLowerCase().trim();
    const targetPageId = pageTitleToId.get(normalizedTitle);

    if (targetPageId && targetPageId !== sourcePageId) {
      await repo.addLink(sourcePageId, targetPageId, linkType);
      await repo.removeGhostLink(link.title, sourcePageId, linkType);
    } else if (!targetPageId) {
      await repo.addGhostLink(link.title, sourcePageId, linkType);
    }
  }
}
