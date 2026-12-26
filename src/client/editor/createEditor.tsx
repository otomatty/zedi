import {
  Editor,
  Extension,
  InputRule,
  Mark,
  Node,
  mergeAttributes,
  type ChainedCommands,
} from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { PluginKey } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import Suggestion from "@tiptap/suggestion";
import { createRoot } from "hono/jsx/dom/client";
import type * as Y from "yjs";
import { AiCitations, trackCursor } from "./aiCitations";
import { ImageNode } from "./imageNode";
import {
  createImageUpload,
  type ImageHost,
  type ImageInput,
  type ImageTarget,
} from "./imageUpload";
import { SLASH_ITEMS, filterSlashItems, type SlashItem } from "./slashItems";
import type { Awareness } from "y-protocols/awareness";
import { SharedCarets } from "./sharedCarets";
import { findSlashMatch, findWikiLinkMatch } from "./suggestionMatch";
import { createSuggestionRenderer } from "./suggestionPopup";
import { TAG_INPUT_PATTERN } from "./tagPattern";
import { WikiLinkChip } from "./WikiLinkChip";

export interface LinkTarget {
  id: string;
  title: string;
}

interface WikiLinkOptions {
  searchTargets: (query: string) => Promise<LinkTarget[]>;
  createTarget?: (title: string) => LinkTarget;
}

type WikiLinkItem = LinkTarget | { createTitle: string };

export const normalizeLinkTitle = (title: string): string => title.trim().toLowerCase();

const WikiLink = Node.create<WikiLinkOptions>({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addOptions() {
    return { searchTargets: async () => [] };
  },
  addAttributes() {
    return { title: { default: "" }, targetId: { default: null } };
  },
  parseHTML() {
    return [{ tag: "span[data-wiki-link]" }];
  },
  renderHTML({ HTMLAttributes, node }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-wiki-link": "" }),
      `[[${node.attrs.title}]]`,
    ];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.className = "wiki-link";
      dom.contentEditable = "false";
      const root = createRoot(dom);
      const paint = (n: typeof node) =>
        root.render(<WikiLinkChip title={n.attrs.title} targetId={n.attrs.targetId} />);
      paint(node);
      return {
        dom,
        update: (updated) => {
          if (updated.type.name !== "wikiLink") return false;
          paint(updated);
          return true;
        },
        destroy: () => root.unmount(),
        ignoreMutation: () => true,
      };
    };
  },
  addProseMirrorPlugins() {
    return [
      Suggestion<WikiLinkItem, WikiLinkItem>({
        editor: this.editor,
        char: "[[",
        pluginKey: new PluginKey("wikiLinkSuggestion"),
        allowSpaces: true,
        findSuggestionMatch: ({ $position }) => findWikiLinkMatch($position),
        items: async ({ query }) => {
          const targets = await this.options.searchTargets(query);
          const title = query.trim();
          if (
            !this.options.createTarget ||
            !title ||
            title.length > 200 ||
            title.includes("[") ||
            title.includes("]")
          ) {
            return targets;
          }
          const key = normalizeLinkTitle(title);
          return targets.some((target) => normalizeLinkTitle(target.title) === key)
            ? targets
            : [...targets, { createTitle: title }];
        },
        command: ({ editor, range, props }) => {
          const target =
            "createTitle" in props ? this.options.createTarget?.(props.createTitle) : props;
          if (!target) return;
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([
              { type: "wikiLink", attrs: { title: target.title, targetId: target.id } },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: createSuggestionRenderer<WikiLinkItem>(
          (item) =>
            "createTitle" in item ? `「${item.createTitle}」というページを作る` : item.title,
          "一致するページがありません",
          (item) => ("createTitle" in item ? { icon: "plus" } : {}),
        ),
      }),
    ];
  },
});

const Tag = Mark.create({
  name: "tag",
  inclusive: false,
  parseHTML() {
    return [{ tag: "span[data-tag]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-tag": "", class: "tag" }), 0];
  },
  addInputRules() {
    return [
      new InputRule({
        find: TAG_INPUT_PATTERN,
        handler: ({ state, range, match }) => {
          const name = match[1];
          if (!name) return null;
          const from = range.from + match[0].indexOf("#");
          state.tr
            .addMark(from, from + 1 + name.length, this.type.create())
            .insertText(" ", range.to)
            .removeStoredMark(this.type);
        },
      }),
    ];
  },
});

function applySlash(chain: ChainedCommands, id: SlashItem["id"]): ChainedCommands {
  switch (id) {
    case "heading1":
      return chain.setNode("heading", { level: 1 });
    case "heading2":
      return chain.setNode("heading", { level: 2 });
    case "bulletList":
      return chain.toggleBulletList();
    case "codeBlock":
      return chain.toggleCodeBlock();
    case "blockquote":
      return chain.toggleBlockquote();
    case "divider":
      return chain.setHorizontalRule();
    case "image":
      return chain;
  }
}

interface ImageUploadApi {
  insert: (inputs: readonly ImageInput[], target?: ImageTarget) => boolean;
  track: (pos: number) => number | null;
  untrack: (id: number) => void;
  isTracked: (id: number) => boolean;
}

const ImageUpload = Extension.create<{ host: ImageHost | null }, ImageUploadApi>({
  name: "imageUpload",
  addOptions() {
    return { host: null };
  },
  addStorage() {
    return { insert: () => true, track: () => null, untrack: () => {}, isTracked: () => false };
  },
  addProseMirrorPlugins() {
    const { host } = this.options;
    if (!host) return [];
    const upload = createImageUpload(host);
    const { plugin } = upload;
    this.storage.insert = (inputs, target) => upload.insert(this.editor.view, inputs, target);
    this.storage.track = (pos) => upload.track(this.editor.view, pos);
    this.storage.untrack = (id) => upload.untrack(this.editor.view, id);
    this.storage.isTracked = (id) => upload.isTracked(this.editor.view, id);
    return [plugin];
  },
});

const SlashCommand = Extension.create<{ openImageDialog: () => void }>({
  name: "slashCommand",
  addOptions() {
    return { openImageDialog: () => {} };
  },
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        char: "/",
        pluginKey: new PluginKey("slashCommand"),
        findSuggestionMatch: ({ $position }) => findSlashMatch($position),
        items: ({ query }) => (query ? filterSlashItems(query) : [...SLASH_ITEMS]),
        command: ({ editor, range, props }) => {
          const chain = editor.chain().focus().deleteRange(range);
          if (props.id === "image") {
            chain.run();
            this.options.openImageDialog();
            return;
          }
          applySlash(chain, props.id).run();
        },
        render: createSuggestionRenderer<SlashItem>(
          (i) => i.title,
          "コマンドがありません",
          (i) => ({ icon: i.icon, hint: i.hint }),
        ),
      }),
    ];
  },
});

const imageUploadOf = (editor: Editor) =>
  (editor.storage as unknown as { imageUpload?: ImageUploadApi }).imageUpload;

// 置き換えのダイアログを開いている間も、画像の位置を追う。閉じたら untrackImage で外す。
export const trackImage = (editor: Editor, pos: number): number | null =>
  imageUploadOf(editor)?.track(pos) ?? null;

export const untrackImage = (editor: Editor, id: number): void =>
  imageUploadOf(editor)?.untrack(id);

export const imageTargetValid = (editor: Editor, id: number): boolean =>
  imageUploadOf(editor)?.isTracked(id) ?? false;

// 置き換え先が見つからないときだけ false。
export function insertImages(
  editor: Editor,
  inputs: readonly ImageInput[],
  target?: ImageTarget,
): boolean {
  return imageUploadOf(editor)?.insert(inputs, target) ?? true;
}

export function createEditor(
  options: WikiLinkOptions & {
    element: HTMLElement;
    collaboration?: {
      doc: Y.Doc;
      provider: { awareness: Awareness };
      user: { name: string; color: string };
      // `tiptap` は毎キー送信する。`shared` は送信をまとめる(sharedCarets.ts)。
      carets?: "shared" | "tiptap" | "off";
    };
    images?: ImageHost;
  },
): Editor {
  const collab = options.collaboration;
  const editor = new Editor({
    element: options.element,
    extensions: [
      ...(collab
        ? [
            StarterKit.configure({ undoRedo: false }),
            Collaboration.configure({ document: collab.doc }),
            ...(collab.carets === "off"
              ? []
              : collab.carets === "tiptap"
                ? [CollaborationCaret.configure({ provider: collab.provider, user: collab.user })]
                : [
                    SharedCarets.configure({
                      awareness: collab.provider.awareness,
                      user: collab.user,
                    }),
                  ]),
          ]
        : [StarterKit]),
      WikiLink.configure({
        searchTargets: options.searchTargets,
        createTarget: options.createTarget,
      }),
      Tag,
      ImageNode.configure({
        requestReplace: (pos) => options.images?.openInsertDialog(pos),
      }),
      ImageUpload.configure({ host: options.images ?? null }),
      SlashCommand.configure({ openImageDialog: () => options.images?.openInsertDialog() }),
      AiCitations,
    ],
    editorProps: { attributes: { class: "prose", "aria-label": "本文" } },
  });
  trackCursor(editor);
  return editor;
}
