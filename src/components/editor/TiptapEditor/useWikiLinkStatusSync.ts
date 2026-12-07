import { useEffect, useMemo, useRef } from "react";
import { Editor } from "@tiptap/react";
import { extractWikiLinksFromContent, getUniqueWikiLinkTitles } from "@/lib/wikiLinkUtils";
import { useWikiLinkExistsChecker } from "@/hooks/pages/usePageQueries";
import { useNoteTitleIndex } from "@/hooks/notes/useNoteQueries";

interface UseWikiLinkStatusSyncOptions {
  editor: Editor | null;
  content: string;
  pageId: string | undefined;
  onChange: (content: string) => void;
  /**
   * `null` は個人ページ。文字列なら `useNoteTitleIndex` のノート内タイトルで存在判定し、
   * 同じノートの WikiLink が「存在しない」と誤判定されて壊れた表示になるのを防ぐ（Issue #713 Phase 4 / #860 Phase 6）。
   */
  pageNoteId?: string | null;
}

export function useWikiLinkStatusSync({
  editor,
  content,
  pageId,
  onChange,
  pageNoteId = null,
}: UseWikiLinkStatusSyncOptions): void {
  const noteTitleIndexQuery = useNoteTitleIndex(pageNoteId ?? "", {
    enabled: Boolean(pageNoteId),
  });
  const { checkExistence } = useWikiLinkExistsChecker({
    pageNoteId,
    notePages: pageNoteId ? noteTitleIndexQuery.data : undefined,
  });
  // editor の content 変更で頻繁に再レンダーされるため、map+sort+join の O(n log n)
  // をメモ化して打鍵時のコストを抑える。`noteTitleIndexQuery.data` の参照が
  // 変わったときのみ再計算される（React Query は同一データなら参照を保つ）。
  // Memoize the signature so keystroke-driven re-renders don't repeat the
  // O(n log n) map/sort/join over the note's title index. React Query keeps a
  // stable reference for unchanged data, so this only re-computes on real changes.
  const noteTitleIndexData = noteTitleIndexQuery.data;
  const pageScopeSignature = useMemo(() => {
    if (pageNoteId === null) return "personal";
    if (noteTitleIndexData === undefined) return `note:${pageNoteId}:loading`;
    return `note:${pageNoteId}:${noteTitleIndexData
      .map((page) => `${page.id}:${page.title.trim().toLowerCase()}`)
      .sort()
      .join("|")}`;
  }, [pageNoteId, noteTitleIndexData]);

  // 最後にチェックした状態を追跡
  const lastCheckedRef = useRef<{
    pageId: string | null;
    wikiLinkCount: number;
    pageScopeSignature: string | null;
  }>({ pageId: null, wikiLinkCount: 0, pageScopeSignature: null });

  useEffect(() => {
    if (!editor || !content || !pageId) {
      return;
    }

    // 現在のWikiLink数を取得
    const currentWikiLinks = extractWikiLinksFromContent(content);
    const currentCount = currentWikiLinks.length;

    // チェックが必要かどうかを判定
    const isNewPage = lastCheckedRef.current.pageId !== pageId;
    const hasMoreWikiLinks = currentCount > lastCheckedRef.current.wikiLinkCount;
    const hasScopeChanged = lastCheckedRef.current.pageScopeSignature !== pageScopeSignature;

    // ページ/リンク数/解決スコープのいずれも変わらないときだけスキップする。
    // Re-run when the resolution scope changes, even if the page id and count stay the same.
    if (!isNewPage && !hasMoreWikiLinks && !hasScopeChanged) {
      return;
    }

    const updateWikiLinkStatus = async () => {
      if (currentWikiLinks.length === 0) {
        lastCheckedRef.current = { pageId, wikiLinkCount: 0, pageScopeSignature };
        return;
      }

      // ユニークなタイトルリストを取得
      const titles = getUniqueWikiLinkTitles(currentWikiLinks);

      // ページの存在確認と参照状態を一括チェック
      const { pageTitles, referencedTitles, pageTitleToId } = await checkExistence(titles, pageId);

      // チェック準備ができていない場合はスキップ（次回再試行）
      if (pageTitles.size === 0 && titles.length > 0) {
        return;
      }

      // エディター内のWikiLinkマークを検索して更新が必要なものを収集
      const updates = collectWikiLinkUpdates(editor, pageTitles, referencedTitles, pageTitleToId);

      // チェック完了を記録
      lastCheckedRef.current = { pageId, wikiLinkCount: currentCount, pageScopeSignature };

      // 更新を適用
      if (updates.length > 0) {
        applyWikiLinkUpdates(editor, updates);

        // 変更を永続化
        const json = JSON.stringify(editor.getJSON());
        onChange(json);
      }
    };

    // コンテンツ反映を待ってから実行
    const timer = setTimeout(updateWikiLinkStatus, 150);
    return () => clearTimeout(timer);
  }, [editor, content, checkExistence, pageId, onChange, pageScopeSignature]);
}

// --- ヘルパー関数 ---

interface WikiLinkUpdate {
  from: number;
  to: number;
  exists: boolean;
  referenced: boolean;
  /** `null` のときは updateAttributes の payload から外し、解決済みの id を消さない。 */
  targetId: string | null;
}

function collectWikiLinkUpdates(
  editor: Editor,
  pageTitles: Set<string>,
  referencedTitles: Set<string>,
  pageTitleToId: Map<string, string>,
): WikiLinkUpdate[] {
  const updates: WikiLinkUpdate[] = [];
  const { doc } = editor.state;

  doc.descendants((node, pos) => {
    if (!node.isText || node.marks.length === 0) return;

    node.marks.forEach((mark) => {
      if (mark.type.name !== "wikiLink") return;

      const normalizedTitle = (mark.attrs.title as string).toLowerCase().trim();
      const newExists = pageTitles.has(normalizedTitle);
      const newReferenced = referencedTitles.has(normalizedTitle);
      // 解決済みなら id を埋める (issue #737)。未解決時は `null` を返すと
      // 適用フェーズで属性ペイロードから外し、既存の `targetId` を温存する。
      // Populate `targetId` when the link resolves (issue #737). A `null`
      // means "don't touch" — the apply step skips the field so a previously
      // populated id is preserved through transient unresolved states.
      const resolvedId = newExists ? (pageTitleToId.get(normalizedTitle) ?? null) : null;
      const currentTargetId = typeof mark.attrs.targetId === "string" ? mark.attrs.targetId : null;
      const targetIdChanged = resolvedId !== null && resolvedId !== currentTargetId;

      // ステータスが変わった場合のみ更新対象に追加
      if (
        mark.attrs.exists !== newExists ||
        mark.attrs.referenced !== newReferenced ||
        targetIdChanged
      ) {
        updates.push({
          from: pos,
          to: pos + node.nodeSize,
          exists: newExists,
          referenced: newReferenced,
          targetId: targetIdChanged ? resolvedId : null,
        });
      }
    });
  });

  return updates;
}

function applyWikiLinkUpdates(editor: Editor, updates: WikiLinkUpdate[]): void {
  // 位置がずれないよう逆順で適用
  for (const update of updates.reverse()) {
    const attrs: Record<string, unknown> = {
      exists: update.exists,
      referenced: update.referenced,
    };
    // `targetId` を渡すのは「新しく解決された」ときだけ。`null` のまま
    // 上書きすると、解決状態が一時的に外れた瞬間に id を失ってしまう。
    // Only include `targetId` when we actually resolved a new id; passing
    // `null` would clobber a previously-resolved id during transient
    // unresolved windows (e.g. note-page list still loading).
    if (update.targetId !== null) {
      attrs.targetId = update.targetId;
    }
    editor
      .chain()
      .setTextSelection({ from: update.from, to: update.to })
      .extendMarkRange("wikiLink")
      .updateAttributes("wikiLink", attrs)
      .run();
  }
}
