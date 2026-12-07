/** 確定せずにキャレットが移動しても node は残る。 */
import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { MediaPlaceholderNodeView } from "../MediaPlaceholderNodeView.tsx";

export type MediaPlaceholderMode = "image" | "video";

export interface MediaPlaceholderOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    mediaPlaceholder: {
      insertMediaPlaceholder: (options: { mode: MediaPlaceholderMode }) => ReturnType;
    };
  }
}

export const MediaPlaceholderExtension = Node.create<MediaPlaceholderOptions>({
  name: "mediaPlaceholder",

  group: "block",

  atom: true,

  selectable: true,

  draggable: false,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      mode: {
        default: "image" as MediaPlaceholderMode,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-mode");
          return raw === "video" ? "video" : "image";
        },
        renderHTML: (attributes) => ({
          "data-mode": (attributes.mode as MediaPlaceholderMode) ?? "image",
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="media-placeholder"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "media-placeholder",
      }),
    ];
  },

  addCommands() {
    return {
      insertMediaPlaceholder:
        ({ mode }) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { mode } }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(MediaPlaceholderNodeView);
  },
});
