import { Extension, type Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { PmNode as DraftNode } from "../ai/markdownToDoc";

export interface CitedLine {
  line: number;
  ns: number[];
}

interface Highlight {
  cited: readonly CitedLine[];
  flash?: number;
}

type Meta = Highlight | "unflash";

const FLASH_MS = 1_600;
const key = new PluginKey<DecorationSet>("aiCitations");

const cls = (flash: boolean) => (flash ? "cited flash" : "cited");

// 点滅は、依頼のときの行番号ではなく、いま編集に追従している印からクラスだけを外す。
function unflash(doc: PmNode, set: DecorationSet): DecorationSet {
  return DecorationSet.create(
    doc,
    set
      .find()
      .map(({ from, to, spec }) =>
        Decoration.node(
          from,
          to,
          { class: cls(false), "data-cite": (spec as { ns: number[] }).ns.join(",") },
          spec as { ns: number[] },
        ),
      ),
  );
}

function build(doc: PmNode, { cited, flash }: Highlight): DecorationSet {
  const decorations: Decoration[] = [];
  for (const { line, ns } of cited) {
    const node = doc.maybeChild(line);
    if (!node) continue;
    let from = 0;
    for (let i = 0; i < line; i += 1) from += doc.child(i).nodeSize;
    decorations.push(
      Decoration.node(
        from,
        from + node.nodeSize,
        { class: cls(line === flash), "data-cite": ns.join(",") },
        { ns },
      ),
    );
  }
  return DecorationSet.create(doc, decorations);
}

export const AiCitations = Extension.create({
  name: "aiCitations",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const next = tr.getMeta(key) as Meta | undefined;
            if (next === "unflash") return unflash(tr.doc, set.map(tr.mapping, tr.doc));
            return next ? build(tr.doc, next) : set.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

const timers = new WeakMap<Editor, ReturnType<typeof setTimeout>>();

/** 行番号は最上位ブロックの順番。`flash` の行だけ点滅させ、しばらくして戻す。 */
export function highlightLines(editor: Editor, cited: readonly CitedLine[], flash?: number): void {
  clearTimeout(timers.get(editor));
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(key, { cited, flash }));
  if (flash === undefined) return;
  timers.set(
    editor,
    setTimeout(() => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(key, "unflash"));
    }, FLASH_MS),
  );
}

/** クライアントが API に送る行。引用の行番号と同じ数え方(最上位ブロック)にする。 */
export function editorLines(editor: Editor): string[] {
  const lines: string[] = [];
  editor.state.doc.forEach((node) =>
    lines.push(
      node.textBetween(0, node.content.size, "\n", (leaf) =>
        leaf.type.name === "wikiLink" ? `[[${String(leaf.attrs.title)}]]` : "",
      ),
    ),
  );
  return lines;
}

export function scrollToLine(editor: Editor, line: number): void {
  const doc = editor.state.doc;
  if (line < 0 || line >= doc.childCount) return;
  let from = 0;
  for (let i = 0; i < line; i += 1) from += doc.child(i).nodeSize;
  const element = editor.view.nodeDOM(from);
  if (element instanceof HTMLElement) {
    element.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }
}

const placed = new WeakSet<Editor>();

/** 一度もカーソルを置いていないエディタは、挿入先を末尾にする。 */
export function trackCursor(editor: Editor): void {
  editor.on("focus", () => placed.add(editor));
}

export const hasCursor = (editor: Editor): boolean => placed.has(editor);

export function insertAfterCursor(editor: Editor, nodes: readonly DraftNode[]): void {
  const { doc, selection } = editor.state;
  const at =
    hasCursor(editor) && selection.$to.depth >= 1 ? selection.$to.after(1) : doc.content.size;
  editor.commands.insertContentAt(at, nodes as DraftNode[]);
}

export function appendLinkLine(editor: Editor, title: string, targetId: string): void {
  editor.commands.insertContentAt(editor.state.doc.content.size, [
    { type: "paragraph", content: [{ type: "wikiLink", attrs: { title, targetId } }] },
  ]);
}
