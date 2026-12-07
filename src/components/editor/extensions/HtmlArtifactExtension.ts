import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { HtmlArtifactNodeView } from "../HtmlArtifactNodeView";

export interface HtmlArtifactOptions {
  HTMLAttributes: Record<string, unknown>;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    htmlArtifact: {
      insertHtmlArtifact: (attrs: { content: string; title?: string }) => ReturnType;
      updateHtmlArtifact: (attrs: { content?: string; title?: string }) => ReturnType;
    };
  }
}

/** AI 出力のインタラクティブ HTML（SVG / Canvas / Script）を sandboxed iframe で安全に埋め込む。 */
export const HtmlArtifact = Node.create<HtmlArtifactOptions>({
  name: "htmlArtifact",

  group: "block",

  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      content: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-content") || "",
        renderHTML: (attributes) => ({
          "data-content": attributes.content,
        }),
      },
      title: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-title") || "",
        renderHTML: (attributes) => (attributes.title ? { "data-title": attributes.title } : {}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="html-artifact"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "html-artifact",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(HtmlArtifactNodeView);
  },

  addCommands() {
    return {
      insertHtmlArtifact:
        ({ content, title }) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: { content, title: title ?? "" },
          });
        },
      updateHtmlArtifact:
        (attrs) =>
        ({ commands }) => {
          return commands.updateAttributes(this.name, attrs);
        },
    };
  },
});
