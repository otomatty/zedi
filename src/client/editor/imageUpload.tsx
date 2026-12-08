import type { Node as PMNode } from "@tiptap/pm/model";
import {
  NodeSelection,
  Plugin,
  PluginKey,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import { Decoration, DecorationSet, type EditorProps, type EditorView } from "@tiptap/pm/view";
import { createRoot } from "hono/jsx/dom/client";
import { ImageUploading } from "./ImageUploading";
import { OFFLINE_IMAGE_MESSAGE, imageFileError, imageUrlError } from "./imageRules";

export interface ImageHost {
  noteId: () => string;
  isOnline: () => boolean;
  notify: (messages: string[]) => void;
  upload: (
    noteId: string,
    file: File,
    hooks: { signal: AbortSignal; onProgress: (ratio: number | null) => void },
  ) => Promise<{ src: string }>;
  openInsertDialog: (replacePos?: number) => void;
  onDragChange?: (active: boolean) => void;
}

export type ImageInput =
  | { kind: "file"; file: File; alt: string }
  | { kind: "url"; url: string; alt: string };

export interface ImageTarget {
  pos?: number;
  replacePos?: number;
  // trackImage で登録した置き換え先。ダイアログを開いている間も位置を追う。
  replaceId?: number;
}

export const UPLOAD_FAILED_MESSAGE =
  "画像をアップロードできませんでした。時間をおいて再度お試しください";

// 置き換え先の画像ノードの範囲(from..pos)。pos は終了位置。
interface Followed {
  id: number;
  from: number;
  pos: number;
  invalid: boolean;
  // 共同編集の置き換えで位置の写しが外れたとき、同じ Node オブジェクトを探し直す目印。
  node?: PMNode;
}

interface Holder {
  id: number;
  pos: number;
  // 挿入位置が空の段落だったとき、入れる画像で置き換える。
  replaceEmpty?: boolean;
  // 置き換えのときだけ、元の画像の範囲を追う。
  range?: Followed;
}

interface UploadState {
  holders: Holder[];
  targets: Followed[];
}

type Meta = { add: Holder } | { remove: number } | { track: Followed } | { untrack: number };

interface Pending {
  previewUrl: string;
  progress: number | null;
  abort: AbortController;
  cancelled: boolean;
  repaint?: () => void;
}

let nextId = 0;
const key = new PluginKey<UploadState>("imageUpload");

export function canInsertImages(host: Pick<ImageHost, "isOnline" | "notify">): boolean {
  if (host.isOnline()) return true;
  host.notify([OFFLINE_IMAGE_MESSAGE]);
  return false;
}

// 画像はブロックなので、カーソルのある段落の直後に入れる。
function anchor(state: EditorState, requested: number): { pos: number; replaceEmpty: boolean } {
  const $pos = state.doc.resolve(Math.min(Math.max(requested, 0), state.doc.content.size));
  if ($pos.depth > 0 && $pos.parent.isTextblock) {
    return { pos: $pos.after(), replaceEmpty: $pos.parent.content.size === 0 };
  }
  return { pos: $pos.pos, replaceEmpty: false };
}

const holderOf = (state: EditorState, id: number) =>
  key.getState(state)?.holders.find((holder) => holder.id === id);

const targetOf = (state: EditorState, id: number) =>
  key.getState(state)?.targets.find((target) => target.id === id);

const isImageRange = (doc: EditorState["doc"], from: number, to: number) => {
  const node = doc.nodeAt(from);
  return node?.type.name === "image" && from + node.nodeSize === to;
};

// 開始は右寄せ、終了は左寄せで写す。画像の前後に何が入っても範囲が広がらず、
// 画像が消えたり別物になったら無効にする(setNodeMarkup も deleted を返すので範囲で確かめる)。
// y-tiptap は変わった子の最初から最後までを 1 つの ReplaceStep で入れ直すが、
// 変わらない子の Node は使い回すので、共同編集の更新で写しが外れたら同じオブジェクトを探して取り直す。
// 自分の編集では、ドラッグ移動(uiEvent が drop)のときだけ探す。移動は削除と挿入で範囲がつぶれるが、
// 同じ Node が移った先に残る。貼り付けなどのコピーは元と同じ Node になり、元を消すとコピーへ移ってしまうので探さない。
function follow(tr: Transaction, doc: EditorState["doc"], range: Followed): Followed {
  if (range.invalid) return range;
  const from = tr.mapping.map(range.from, 1);
  const pos = tr.mapping.map(range.pos, -1);
  if (isImageRange(doc, from, pos)) {
    return { ...range, from, pos, node: doc.nodeAt(from) ?? range.node };
  }
  const remote = tr.getMeta(ySyncPluginKey)?.isChangeOrigin === true;
  const found = remote && range.node && locate(doc, range.node);
  if (found) return { ...range, ...found };
  const dropped = tr.getMeta("uiEvent") === "drop" ? droppedAt(tr, range) : null;
  if (dropped) return { ...range, ...dropped };
  return { ...range, from, pos, invalid: true };
}

// ドロップは削除と挿入に分かれて範囲がつぶれる。ProseMirror は落とした先のノードを選択するので、
// 同じ Node が選ばれているときだけその位置を使う。同じ Node の別のコピーを探すと取り違える。
function droppedAt(tr: Transaction, range: Followed): { from: number; pos: number } | null {
  const { selection } = tr;
  if (!(selection instanceof NodeSelection) || !range.node) return null;
  return selection.node === range.node ? { from: selection.from, pos: selection.to } : null;
}

function locate(doc: EditorState["doc"], node: PMNode): { from: number; pos: number } | null {
  let found: { from: number; pos: number } | null = null;
  doc.descendants((child, at) => {
    if (found) return false;
    if (child === node) found = { from: at, pos: at + child.nodeSize };
    return !child.isLeaf;
  });
  return found;
}

function removeHolder(view: EditorView, id: number): void {
  if (!view.isDestroyed && holderOf(view.state, id)) {
    view.dispatch(view.state.tr.setMeta(key, { remove: id } satisfies Meta));
  }
}

function commit(view: EditorView, id: number, src: string, alt: string): void {
  const holder = holderOf(view.state, id);
  if (!holder) return;
  const { state } = view;
  const { image, paragraph } = state.schema.nodes;
  if (!image || !paragraph) return;
  const tr = state.tr.setMeta(key, { remove: id } satisfies Meta);
  if (holder.range) {
    // 範囲は更新のたびに確かめているので、無効でなければ画像ノードに当たる。
    if (!holder.range.invalid) {
      const { from } = holder.range;
      tr.setNodeMarkup(from, undefined, { ...state.doc.nodeAt(from)?.attrs, src });
    }
  } else {
    const before = state.doc.resolve(holder.pos).nodeBefore;
    const from =
      holder.replaceEmpty && before?.isTextblock && before.content.size === 0
        ? holder.pos - before.nodeSize
        : holder.pos;
    const node = image.create({ src, alt });
    tr.replaceWith(
      from,
      holder.pos,
      holder.pos === state.doc.content.size ? [node, paragraph.create()] : node,
    );
  }
  view.dispatch(tr);
}

function imageFiles(files: FileList | null | undefined): File[] {
  return Array.from(files ?? []).filter((file) => file.type.startsWith("image/"));
}

function draggingImages(transfer: DataTransfer | null): boolean {
  if (!transfer || !Array.from(transfer.types).includes("Files")) return false;
  const items = Array.from(transfer.items ?? []);
  return (
    items.length === 0 ||
    items.some(
      (item) => item.kind === "file" && (item.type === "" || item.type.startsWith("image/")),
    )
  );
}

const unmounts = new WeakMap<Node, () => void>();

function placeholderDom(
  view: EditorView,
  id: number,
  pending: Map<number, Pending>,
  release: (id: number) => void,
): HTMLElement {
  const dom = document.createElement("div");
  dom.className = "editor-image";
  dom.setAttribute("data-uploading", "");
  dom.contentEditable = "false";
  const root = createRoot(dom);
  const paint = () => {
    const current = pending.get(id);
    if (!current) return;
    root.render(
      <ImageUploading
        previewUrl={current.previewUrl}
        progress={current.progress}
        onCancel={() => {
          current.cancelled = true;
          current.abort.abort();
          removeHolder(view, id);
          // 前の画像の完了待ちで後ろに並んでいても、プレビューをすぐ手放す。
          release(id);
        }}
      />,
    );
  };
  const item = pending.get(id);
  if (item) item.repaint = paint;
  paint();
  unmounts.set(dom, () => root.unmount());
  return dom;
}

type InsertFn = (view: EditorView, inputs: readonly ImageInput[], target?: ImageTarget) => void;

function transferProps(host: ImageHost, insert: InsertFn): Partial<EditorProps> {
  return {
    handleDOMEvents: {
      dragenter(view, event) {
        if (view.editable && draggingImages(event.dataTransfer)) host.onDragChange?.(true);
        return false;
      },
      dragover(view, event) {
        if (view.editable && draggingImages(event.dataTransfer)) host.onDragChange?.(true);
        return false;
      },
      dragleave(view, event) {
        if (!view.dom.contains(event.relatedTarget as Node | null)) host.onDragChange?.(false);
        return false;
      },
      dragend() {
        host.onDragChange?.(false);
        return false;
      },
    },
    handleDrop(view, event, _slice, moved) {
      host.onDragChange?.(false);
      if (moved || !view.editable) return false;
      const files = imageFiles(event.dataTransfer?.files);
      if (files.length === 0) return false;
      event.preventDefault();
      const dropped = view.posAtCoords({ left: event.clientX, top: event.clientY });
      insert(
        view,
        files.map((file) => ({ kind: "file", file, alt: "" })),
        { pos: dropped?.pos },
      );
      return true;
    },
    handlePaste(view, event) {
      if (!view.editable) return false;
      const files = imageFiles(event.clipboardData?.files);
      if (files.length === 0) return false;
      event.preventDefault();
      insert(
        view,
        files.map((file) => ({ kind: "file", file, alt: "" })),
      );
      return true;
    },
  };
}

function track(view: EditorView, pos: number): number | null {
  const node = view.state.doc.nodeAt(pos);
  if (node?.type.name !== "image") return null;
  const range = { id: (nextId += 1), from: pos, pos: pos + node.nodeSize, invalid: false, node };
  view.dispatch(view.state.tr.setMeta(key, { track: range } satisfies Meta));
  return range.id;
}

function untrack(view: EditorView, id: number): void {
  view.dispatch(view.state.tr.setMeta(key, { untrack: id } satisfies Meta));
}

const isTracked = (view: EditorView, id: number) => targetOf(view.state, id)?.invalid === false;

// 置き換えでなければ undefined、置き換え先が見つからなければ null。
function replaceSource(state: EditorState, target: ImageTarget): Followed | null | undefined {
  if (target.replaceId !== undefined) {
    const found = targetOf(state, target.replaceId);
    return found && !found.invalid ? found : null;
  }
  if (target.replacePos === undefined) return undefined;
  const node = state.doc.nodeAt(target.replacePos);
  if (node?.type.name !== "image") return null;
  return {
    id: 0,
    from: target.replacePos,
    pos: target.replacePos + node.nodeSize,
    invalid: false,
    node,
  };
}

export function createImageUpload(host: ImageHost): {
  plugin: Plugin<UploadState>;
  // 置き換え先が見つからないときだけ false。
  insert: (view: EditorView, inputs: readonly ImageInput[], target?: ImageTarget) => boolean;
  track: (view: EditorView, pos: number) => number | null;
  untrack: (view: EditorView, id: number) => void;
  isTracked: (view: EditorView, id: number) => boolean;
} {
  const pending = new Map<number, Pending>();

  const release = (id: number) => {
    const item = pending.get(id);
    if (!item) return;
    URL.revokeObjectURL(item.previewUrl);
    pending.delete(id);
  };

  function insert(
    view: EditorView,
    inputs: readonly ImageInput[],
    target: ImageTarget = {},
  ): boolean {
    const source = replaceSource(view.state, target);
    if (source === null) return false;
    if (inputs.length === 0 || !view.editable || !canInsertImages(host)) return true;
    const errors: string[] = [];
    const accepted: ImageInput[] = [];
    for (const input of inputs) {
      const error = input.kind === "file" ? imageFileError(input.file) : imageUrlError(input.url);
      if (error) errors.push(error);
      else accepted.push(input);
    }
    if (errors.length > 0) host.notify(errors);

    const at = target.pos ?? view.state.selection.from;
    let chain = Promise.resolve();
    for (const input of accepted) {
      const id = (nextId += 1);
      const holder: Holder = source
        ? { id, pos: source.pos, range: { ...source, id } }
        : { id, ...anchor(view.state, at) };
      if (input.kind === "url") {
        view.dispatch(view.state.tr.setMeta(key, { add: holder } satisfies Meta));
        chain = chain.then(() => {
          if (!view.isDestroyed) commit(view, holder.id, input.url, input.alt);
        });
        continue;
      }
      const item: Pending = {
        previewUrl: URL.createObjectURL(input.file),
        progress: 0,
        abort: new AbortController(),
        cancelled: false,
      };
      // 見た目は decorations が pending を見て出すので、行を足す前に登録する。
      pending.set(holder.id, item);
      view.dispatch(view.state.tr.setMeta(key, { add: holder } satisfies Meta));
      // 完了順が前後しても、選んだ順に並べて文書へ入れる。
      const settled = host
        .upload(host.noteId(), input.file, {
          signal: item.abort.signal,
          onProgress: (ratio) => {
            item.progress = ratio;
            item.repaint?.();
          },
        })
        .then(
          ({ src }) => ({ src }),
          () => ({ src: null }),
        );
      chain = chain.then(async () => {
        const { src } = await settled;
        const cancelled = item.cancelled;
        release(holder.id);
        if (view.isDestroyed || cancelled) return;
        if (src === null) {
          removeHolder(view, holder.id);
          host.notify([UPLOAD_FAILED_MESSAGE]);
          return;
        }
        commit(view, holder.id, src, input.alt);
      });
    }
    return true;
  }

  const plugin = new Plugin<UploadState>({
    key,
    state: {
      init: () => ({ holders: [], targets: [] }),
      apply(tr, { holders, targets }, _old, next) {
        const mapped = {
          holders: holders.map((holder) => {
            if (!holder.range) return { ...holder, pos: tr.mapping.map(holder.pos) };
            const range = follow(tr, next.doc, holder.range);
            return { ...holder, pos: range.pos, range };
          }),
          targets: targets.map((target) => follow(tr, next.doc, target)),
        };
        const meta = tr.getMeta(key) as Meta | undefined;
        if (!meta) return mapped;
        if ("add" in meta) return { ...mapped, holders: [...mapped.holders, meta.add] };
        if ("track" in meta) return { ...mapped, targets: [...mapped.targets, meta.track] };
        if ("untrack" in meta) {
          return { ...mapped, targets: mapped.targets.filter((t) => t.id !== meta.untrack) };
        }
        return { ...mapped, holders: mapped.holders.filter((h) => h.id !== meta.remove) };
      },
    },
    props: {
      decorations(state) {
        const holders = (key.getState(state)?.holders ?? []).filter(
          (holder) => pending.has(holder.id) && !holder.range?.invalid,
        );
        if (holders.length === 0) return DecorationSet.empty;
        return DecorationSet.create(
          state.doc,
          holders.map((holder) =>
            Decoration.widget(
              holder.pos,
              (view) => placeholderDom(view, holder.id, pending, release),
              {
                key: `image-upload-${holder.id}`,
                side: holder.id,
                ignoreSelection: true,
                stopEvent: () => true,
                destroy: (node) => unmounts.get(node)?.(),
              },
            ),
          ),
        );
      },
      ...transferProps(host, insert),
    },
    view: () => ({
      destroy() {
        for (const item of pending.values()) {
          item.abort.abort();
          URL.revokeObjectURL(item.previewUrl);
        }
        pending.clear();
      },
    }),
  });

  return { plugin, insert, track, untrack, isTracked };
}
