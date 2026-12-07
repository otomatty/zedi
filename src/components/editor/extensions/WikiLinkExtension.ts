import { Mark, markPasteRule, mergeAttributes } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/**
 * キャプチャグループを使わない。`markPasteRule` は最後のキャプチャにだけマークを付け外側を削除するため、
 * 括弧 `[[ ]]` を残すには `match[0]` 全体を対象にする。タイトルは `extractWikiLinkTitle` で取り出す。
 */
export const WIKI_LINK_PASTE_REGEX = /\[\[[^[\]]+\]\]/g;

const WIKI_LINK_TITLE_REGEX = /\[\[([^[\]]+)\]\]/;

function extractWikiLinkTitle(fullMatch: string): string | null {
  const m = fullMatch.match(WIKI_LINK_TITLE_REGEX);
  const title = (m?.[1] ?? "").trim();
  return title || null;
}

/** `newTab` が `true` のとき新タブで開く（Cmd/Ctrl+クリック・中クリック。Issue #931）。 */
export interface WikiLinkClickOptions {
  newTab?: boolean;
}

export interface WikiLinkOptions {
  HTMLAttributes: Record<string, unknown>;
  onLinkClick?: (title: string, options?: WikiLinkClickOptions) => void;
}

function findWikiLinkTarget(
  target: EventTarget | null,
): { element: HTMLElement; title: string } | null {
  if (!(target instanceof Element)) return null;
  const element = target.closest("[data-wiki-link]") as HTMLElement | null;
  if (!element) return null;
  const title = element.getAttribute("data-title");
  if (!title) return null;
  return { element, title };
}

// Link status types:
// - exists=true: Link to an existing page
// - exists=false, referenced=true: No page yet, but referenced from multiple pages
// - exists=false, referenced=false: New link, not referenced elsewhere

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    wikiLink: {
      setWikiLink: (attributes: {
        title: string;
        exists: boolean;
        targetId?: string | null;
      }) => ReturnType;
      unsetWikiLink: () => ReturnType;
    };
  }
}

export const WikiLink = Mark.create<WikiLinkOptions>({
  name: "wikiLink",

  priority: 1000,

  addOptions() {
    return {
      HTMLAttributes: {},
      onLinkClick: undefined,
    };
  },

  addAttributes() {
    return {
      title: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-title"),
        renderHTML: (attributes) => ({
          "data-title": attributes.title,
        }),
      },
      exists: {
        default: true,
        parseHTML: (element) => element.getAttribute("data-exists") === "true",
        renderHTML: (attributes) => ({
          "data-exists": String(attributes.exists),
        }),
      },
      referenced: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-referenced") === "true",
        renderHTML: (attributes) => ({
          "data-referenced": String(attributes.referenced),
        }),
      },
      /** `null`（未解決・旧データ）のときリネーム伝播はタイトル文字列にフォールバックする（issue #737）。 */
      targetId: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-target-id");
          if (typeof raw !== "string") return null;
          const normalized = raw.trim();
          return normalized.length > 0 ? normalized : null;
        },
        renderHTML: (attributes) => {
          const value = attributes.targetId;
          if (typeof value !== "string" || value.length === 0) {
            return {};
          }
          return { "data-target-id": value };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-wiki-link]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const exists =
      HTMLAttributes["data-exists"] === "true" || HTMLAttributes["data-exists"] === true;
    const referenced =
      HTMLAttributes["data-referenced"] === "true" || HTMLAttributes["data-referenced"] === true;

    // Determine CSS class based on link status
    let className = "wiki-link";
    if (!exists) {
      className = referenced ? "wiki-link-referenced" : "wiki-link-ghost";
    }

    return [
      "span",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-wiki-link": "",
        class: className,
      }),
      0,
    ];
  },

  addPasteRules() {
    return [
      markPasteRule({
        find: WIKI_LINK_PASTE_REGEX,
        type: this.type,
        getAttributes: (match) => {
          // match[0] は `[[Title]]` 全体。ここからタイトルのみを取り出す。
          // match[0] is the full `[[Title]]` literal; extract only the title.
          const title = extractWikiLinkTitle(match[0] ?? "");
          if (!title) return false;
          return { title, exists: false, referenced: false, targetId: null };
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      "Mod-[": () => false, // Prevent default
    };
  },

  addProseMirrorPlugins() {
    const { onLinkClick } = this.options;

    return [
      new Plugin({
        key: new PluginKey("wikiLinkClick"),
        props: {
          handleClick: (_view, _pos, event) => {
            if (!onLinkClick) return false;

            const hit = findWikiLinkTarget(event.target);
            if (!hit) return false;

            // Issue #931: Cmd/Ctrl+クリックは新タブで開く。span 要素は
            // ネイティブリンクではないため、いずれの場合も自前で navigate / open
            // を呼ぶ必要があり、`preventDefault` は両ケースで実行する。
            // Issue #931: Cmd/Ctrl+click opens in a new tab. The wiki-link
            // span is not a native anchor, so both branches navigate via the
            // callback and we always call `preventDefault`.
            const newTab = event.metaKey || event.ctrlKey;
            event.preventDefault();
            event.stopPropagation();
            onLinkClick(hit.title, { newTab });
            return true;
          },
          handleDOMEvents: {
            // Issue #931: 中クリック（マウスホイールクリック）も新タブ扱い。
            // ProseMirror の `handleClick` は左クリックのみ発火するため、
            // 中クリックは `auxclick` で別途処理する。
            // Issue #931: middle-click also opens in a new tab. ProseMirror's
            // `handleClick` only fires for the primary button, so we register
            // an `auxclick` listener to catch button === 1.
            auxclick: (_view, event) => {
              if (!onLinkClick) return false;
              if (event.button !== 1) return false;
              const hit = findWikiLinkTarget(event.target);
              if (!hit) return false;
              event.preventDefault();
              event.stopPropagation();
              onLinkClick(hit.title, { newTab: true });
              return true;
            },
          },
        },
      }),
    ];
  },
});
