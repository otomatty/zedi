import { useCallback, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { useWikiLinkExistsChecker } from "@/hooks/pages/usePageQueries";

export interface UseBubbleMenuWikiLinkOptions {
  /** `null` の間、`convertToWikiLink` / `unsetWikiLink` は no-op、`isWikiLinkSelection` は `false`。 */
  editor: Editor | null;
  pageId?: string;
}

export interface UseBubbleMenuWikiLinkResult {
  isWikiLinkSelection: boolean;
  convertToWikiLink: () => Promise<void>;
  unsetWikiLink: () => void;
  isConverting: boolean;
}

/** 解決済みページがあれば `targetId` も埋める。同名ページを id で区別するため（issue #737）。 */
export function useBubbleMenuWikiLink({
  editor,
  pageId,
}: UseBubbleMenuWikiLinkOptions): UseBubbleMenuWikiLinkResult {
  const { checkExistence } = useWikiLinkExistsChecker();
  const [isConverting, setIsConverting] = useState(false);
  const convertingRef = useRef(false);

  const isWikiLinkSelection = editor?.isActive("wikiLink") ?? false;

  const convertToWikiLink = useCallback(async () => {
    if (!editor) return;
    if (convertingRef.current) return;

    const { from, to } = editor.state.selection;
    const text = editor.state.doc.textBetween(from, to, null, "￼").trim();
    if (!text) return;

    convertingRef.current = true;
    setIsConverting(true);
    try {
      let exists = false;
      let referenced = false;
      let targetId: string | null = null;
      if (pageId !== undefined) {
        const { pageTitles, referencedTitles, pageTitleToId } = await checkExistence(
          [text],
          pageId,
        );
        const normalized = text.toLowerCase().trim();
        exists = pageTitles.has(normalized);
        referenced = referencedTitles.has(normalized);
        // 解決済みターゲット ID を埋めることで、後続のリネーム伝播が同名ページとの
        // 衝突を ID 一致で回避できる（issue #737）。未解決時は `null` のまま残し、
        // 旧データと同様にタイトル一致 fallback を許す。
        // Populate the resolved target id so future rename propagation can
        // disambiguate same-title pages by id (issue #737). Leaving it null
        // preserves the legacy title-only fallback path for unresolved marks.
        targetId = pageTitleToId.get(normalized) ?? null;
      }

      const { from: currentFrom, to: currentTo } = editor.state.selection;
      const currentText = editor.state.doc.textBetween(currentFrom, currentTo, null, "￼").trim();
      if (currentText !== text) return;

      editor
        .chain()
        .focus()
        .deleteRange({ from: currentFrom, to: currentTo })
        .insertContent([
          {
            type: "text",
            marks: [
              {
                type: "wikiLink",
                attrs: { title: text, exists, referenced, targetId },
              },
            ],
            text: `[[${text}]]`,
          },
        ])
        .run();
    } finally {
      convertingRef.current = false;
      setIsConverting(false);
    }
  }, [editor, pageId, checkExistence]);

  const unsetWikiLink = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().unsetWikiLink().run();
  }, [editor]);

  return { isWikiLinkSelection, convertToWikiLink, unsetWikiLink, isConverting };
}
