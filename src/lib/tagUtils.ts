/** `exists`: タグ名と同名のページが現在のスコープで解決できるか。`referenced`: 他ページでも同じタグが使われているか。 */
export interface TagInfo {
  name: string;
  exists: boolean;
  referenced: boolean;
}

function normalizeTagNameAttr(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** 走査順はドキュメント順。 */
export function extractTagsFromContent(content: string): TagInfo[] {
  if (!content) return [];

  try {
    const parsed = JSON.parse(content);
    const tags: TagInfo[] = [];

    const traverse = (node: unknown) => {
      if (!node || typeof node !== "object") return;

      const n = node as Record<string, unknown>;

      if (Array.isArray(n.marks)) {
        for (const mark of n.marks) {
          if (
            mark &&
            typeof mark === "object" &&
            (mark as Record<string, unknown>).type === "tag"
          ) {
            const attrs = (mark as Record<string, unknown>).attrs as
              | Record<string, unknown>
              | undefined;
            const name = normalizeTagNameAttr(attrs?.name);
            if (name) {
              tags.push({
                name,
                exists: Boolean(attrs?.exists),
                referenced: Boolean(attrs?.referenced),
              });
            }
          }
        }
      }

      if (Array.isArray(n.content)) {
        for (const child of n.content) {
          traverse(child);
        }
      }
    };

    traverse(parsed);
    return tags;
  } catch {
    return [];
  }
}

/** `pageTitles` / `referencedTitles` は小文字・トリム正規化済みの集合。`pageTitleToId` を渡すと `targetId` も埋め（issue #737）、省略時は既存の `targetId` を温存する。 */
export function updateTagAttributes(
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

      if (Array.isArray(n.marks)) {
        n.marks = n.marks.map((mark) => {
          if (
            mark &&
            typeof mark === "object" &&
            (mark as Record<string, unknown>).type === "tag"
          ) {
            const attrs = (mark as Record<string, unknown>).attrs as
              | Record<string, unknown>
              | undefined;
            const name = normalizeTagNameAttr(attrs?.name);
            if (name && attrs) {
              const normalizedName = name.toLowerCase();
              const newExists = pageTitles.has(normalizedName);
              const newReferenced = referencedTitles.has(normalizedName);
              // 解決済みターゲット ID を埋める (issue #737)。`null` のまま
              // 上書きしない (既存値温存) ため、resolved 時のみ書き換え対象。
              // Populate the resolved target id (issue #737). Never overwrite
              // an existing id with `null`; only update when resolved.
              const resolvedTargetId =
                newExists && pageTitleToId !== undefined
                  ? (pageTitleToId.get(normalizedName) ?? null)
                  : null;
              const currentTargetId = typeof attrs.targetId === "string" ? attrs.targetId : null;
              const targetIdChanged =
                resolvedTargetId !== null && resolvedTargetId !== currentTargetId;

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

      if (Array.isArray(n.content)) {
        n.content = n.content.map(traverse);
      }

      return n;
    };

    const updated = traverse(parsed);
    // 変更が無いときは元の文字列をそのまま返し、等価だが整形が違う JSON で
    // 書き直して余計な差分を呼び出し側に伝播させないようにする。
    // When nothing changed, return the original content unchanged instead of
    // re-stringifying into a potentially minified equivalent; avoids spurious
    // "content changed" signals for downstream consumers.
    if (!hasChanges) {
      return { content, hasChanges: false };
    }
    return {
      content: JSON.stringify(updated),
      hasChanges,
    };
  } catch {
    return { content, hasChanges: false };
  }
}

/** 大文字小文字を区別せず、最初の出現の表記と順序を保つ。 */
export function getUniqueTagNames(tags: TagInfo[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const tag of tags) {
    const normalized = tag.name.toLowerCase().trim();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(tag.name);
    }
  }

  return result;
}
