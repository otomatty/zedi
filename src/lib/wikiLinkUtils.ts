/** `exists`: 同名ページが解決可能か。`referenced`: 他ページからゴーストリンクで参照されているか。 */
export interface WikiLinkInfo {
  title: string;
  exists: boolean;
  referenced: boolean;
}

export function extractWikiLinksFromContent(content: string): WikiLinkInfo[] {
  if (!content) return [];

  try {
    const parsed = JSON.parse(content);
    const wikiLinks: WikiLinkInfo[] = [];

    const traverse = (node: unknown) => {
      if (!node || typeof node !== "object") return;

      const n = node as Record<string, unknown>;

      // Check marks for wikiLink
      if (Array.isArray(n.marks)) {
        for (const mark of n.marks) {
          if (
            mark &&
            typeof mark === "object" &&
            (mark as Record<string, unknown>).type === "wikiLink"
          ) {
            const attrs = (mark as Record<string, unknown>).attrs as
              | Record<string, unknown>
              | undefined;
            if (attrs?.title) {
              wikiLinks.push({
                title: attrs.title as string,
                exists: Boolean(attrs.exists),
                referenced: Boolean(attrs.referenced),
              });
            }
          }
        }
      }

      // Traverse children
      if (Array.isArray(n.content)) {
        for (const child of n.content) {
          traverse(child);
        }
      }
    };

    traverse(parsed);
    return wikiLinks;
  } catch {
    return [];
  }
}

/** `pageTitles` / `referencedTitles` は小文字正規化済み。`pageTitleToId` を渡すと解決したリンクに `targetId` を埋め、リネーム伝播が同名ページと衝突しないようにする（issue #737）。省略時は既存の `targetId` を温存する。 */
export function updateWikiLinkAttributes(
  content: string,
  pageTitles: Set<string>,
  referencedTitles: Set<string>,
  pageTitleToId?: Map<string, string>,
): { content: string; hasChanges: boolean } {
  if (!content) return { content, hasChanges: false };

  try {
    const parsed = JSON.parse(content);
    let hasChanges = false;

    const traverse = (node: unknown): unknown => {
      if (!node || typeof node !== "object") return node;

      const n = { ...(node as Record<string, unknown>) };

      // Check marks for wikiLink
      if (Array.isArray(n.marks)) {
        n.marks = n.marks.map((mark) => {
          if (
            mark &&
            typeof mark === "object" &&
            (mark as Record<string, unknown>).type === "wikiLink"
          ) {
            const attrs = (mark as Record<string, unknown>).attrs as
              | Record<string, unknown>
              | undefined;
            if (attrs?.title) {
              const normalizedTitle = (attrs.title as string).toLowerCase().trim();
              const newExists = pageTitles.has(normalizedTitle);
              const newReferenced = referencedTitles.has(normalizedTitle);
              // 解決済みターゲット ID を埋める (issue #737)。`null` のまま
              // 上書きしない (既存値温存) ため、resolved 時のみ書き換え対象。
              // Populate the resolved target id (issue #737). Never overwrite
              // an existing id with `null`; only update when the link
              // resolves and the map provides a fresh id.
              const resolvedTargetId =
                newExists && pageTitleToId !== undefined
                  ? (pageTitleToId.get(normalizedTitle) ?? null)
                  : null;
              const currentTargetId = typeof attrs.targetId === "string" ? attrs.targetId : null;
              const targetIdChanged =
                resolvedTargetId !== null && resolvedTargetId !== currentTargetId;

              // 状態が変わった場合のみ更新
              if (
                attrs.exists !== newExists ||
                attrs.referenced !== newReferenced ||
                targetIdChanged
              ) {
                hasChanges = true;
                const nextAttrs: Record<string, unknown> = {
                  ...attrs,
                  exists: newExists,
                  referenced: newReferenced,
                };
                if (targetIdChanged) {
                  nextAttrs.targetId = resolvedTargetId;
                }
                return {
                  ...mark,
                  attrs: nextAttrs,
                };
              }
            }
          }
          return mark;
        });
      }

      // Traverse children
      if (Array.isArray(n.content)) {
        n.content = n.content.map(traverse);
      }

      return n;
    };

    const updated = traverse(parsed);
    return {
      content: JSON.stringify(updated),
      hasChanges,
    };
  } catch {
    return { content, hasChanges: false };
  }
}

export function getUniqueWikiLinkTitles(wikiLinks: WikiLinkInfo[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const link of wikiLinks) {
    const normalized = link.title.toLowerCase().trim();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(link.title);
    }
  }

  return result;
}
