/** サーバー側 `videoServerExtension.ts` とスキーマを揃え、Tiptap JSON ↔ Y.Doc の往復で互換を保つ。 */
import { Node, mergeAttributes } from "@tiptap/core";

export interface VideoOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    video: {
      setVideo: (options: { src: string; alt?: string; poster?: string | null }) => ReturnType;
    };
  }
}

export const VideoExtension = Node.create<VideoOptions>({
  name: "video",

  group: "block",

  atom: true,

  draggable: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element) => element.getAttribute("src") || null,
        renderHTML: (attributes) => (attributes.src ? { src: attributes.src as string } : {}),
      },
      alt: {
        default: null,
        parseHTML: (element) => element.getAttribute("alt") || null,
        renderHTML: (attributes) => (attributes.alt ? { alt: attributes.alt as string } : {}),
      },
      poster: {
        default: null,
        parseHTML: (element) => element.getAttribute("poster") || null,
        renderHTML: (attributes) =>
          attributes.poster ? { poster: attributes.poster as string } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "video" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "video",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        controls: "true",
        preload: "metadata",
        playsinline: "true",
      }),
    ];
  },

  addCommands() {
    return {
      setVideo:
        ({ src, alt, poster }) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: { src, alt: alt ?? null, poster: poster ?? null },
          });
        },
    };
  },
});
