import { Extension } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const headingLevelClampKey = new PluginKey("headingLevelClamp");

/** 初期 doc は appendTransaction を通らないことがあるため、初回は view マウント直後の queueMicrotask でも反映する。 */
function buildHeadingClampTr(state: EditorState): Transaction | null {
  let tr: Transaction | null = null;
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return;
    const level = typeof node.attrs.level === "number" ? node.attrs.level : 1;
    if (level < 2) {
      tr ??= state.tr;
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, level: 2 });
    }
    // headings only contain inline content; no need to scan descendants further
    return false;
  });
  return tr;
}

export const HeadingLevelClamp = Extension.create({
  name: "headingLevelClamp",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: headingLevelClampKey,
        view(view) {
          queueMicrotask(() => {
            if (view.isDestroyed) return;
            const tr = buildHeadingClampTr(view.state);
            if (tr) {
              view.dispatch(tr);
            }
          });
          return {};
        },
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) {
            return null;
          }
          return buildHeadingClampTr(newState);
        },
      }),
    ];
  },
});
