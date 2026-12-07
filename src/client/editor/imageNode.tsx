import { Node, mergeAttributes } from "@tiptap/core";
import { createRoot } from "hono/jsx/dom/client";
import { ImageToolbar } from "./ImageToolbar";
import { isAllowedImageSrc } from "./imageRules";
import "./image.css";

export interface ImageNodeOptions {
  requestReplace: (pos: number) => void;
}

export const ImageNode = Node.create<ImageNodeOptions>({
  name: "image",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addOptions() {
    return { requestReplace: () => {} };
  },
  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element) => {
          const src = element.getAttribute("src");
          return isAllowedImageSrc(src) ? src : null;
        },
      },
      alt: { default: "", parseHTML: (element) => element.getAttribute("alt") ?? "" },
    };
  },
  parseHTML() {
    return [
      {
        tag: "img[src]",
        getAttrs: (element) => (isAllowedImageSrc(element.getAttribute("src")) ? null : false),
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes)];
  },
  addNodeView() {
    const { editor, options } = this;
    return ({ node, getPos }) => {
      let current = node;
      let selected = false;
      const dom = document.createElement("div");
      dom.className = "editor-image";
      dom.contentEditable = "false";
      const img = document.createElement("img");
      const toolbarHost = document.createElement("div");
      dom.append(img, toolbarHost);
      const root = createRoot(toolbarHost);

      const paint = () => {
        // 保存済みの値でも、共同編集で届いた不正な src は読み込まない。
        const src: unknown = current.attrs.src;
        if (isAllowedImageSrc(src)) img.src = src;
        else img.removeAttribute("src");
        img.alt = String(current.attrs.alt ?? "");
        if (selected) dom.setAttribute("data-selected", "");
        else dom.removeAttribute("data-selected");
        const pos = getPos();
        if (!selected || !editor.isEditable || pos === undefined) {
          root.render(null);
          return;
        }
        root.render(
          <ImageToolbar
            alt={String(current.attrs.alt ?? "")}
            onSaveAlt={(alt) => {
              const at = getPos();
              if (at === undefined) return;
              editor.view.dispatch(
                editor.state.tr.setNodeMarkup(at, undefined, { ...current.attrs, alt }),
              );
            }}
            onReplace={() => {
              const at = getPos();
              if (at !== undefined) options.requestReplace(at);
            }}
            onDelete={() => {
              const at = getPos();
              if (at === undefined) return;
              editor
                .chain()
                .focus()
                .deleteRange({ from: at, to: at + current.nodeSize })
                .run();
            }}
          />,
        );
      };
      paint();

      // 閲覧のみに切り替わったら、選択中でもツールバーを消す。
      let editable = editor.isEditable;
      const onUpdate = () => {
        if (editor.isEditable === editable) return;
        editable = editor.isEditable;
        paint();
      };
      editor.on("update", onUpdate);

      return {
        dom,
        update: (updated) => {
          if (updated.type !== current.type) return false;
          current = updated;
          paint();
          return true;
        },
        selectNode: () => {
          selected = true;
          paint();
        },
        deselectNode: () => {
          selected = false;
          paint();
        },
        stopEvent: (event) => toolbarHost.contains(event.target as Element),
        ignoreMutation: () => true,
        destroy: () => {
          editor.off("update", onUpdate);
          root.unmount();
        },
      };
    };
  },
});
