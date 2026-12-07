import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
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
}

export const UPLOAD_FAILED_MESSAGE =
  "画像をアップロードできませんでした。時間をおいて再度お試しください";

interface Holder {
  id: number;
  pos: number;
  mode: "insert" | "replace";
  // 挿入位置が空の段落だったとき、入れる画像で置き換える。
  replaceEmpty: boolean;
}

type Meta = { add: Holder } | { remove: number };

interface Pending {
  previewUrl: string;
  progress: number | null;
  abort: AbortController;
  cancelled: boolean;
  repaint?: () => void;
}

const key = new PluginKey<Holder[]>("imageUpload");

export function canInsertImages(host: Pick<ImageHost, "isOnline" | "notify">): boolean {
  if (host.isOnline()) return true;
  host.notify([OFFLINE_IMAGE_MESSAGE]);
  return false;
}

// 画像はブロックなので、カーソルのある段落の直後に入れる。
function anchor(state: EditorState, requested: number): Pick<Holder, "pos" | "replaceEmpty"> {
  const $pos = state.doc.resolve(Math.min(Math.max(requested, 0), state.doc.content.size));
  if ($pos.depth > 0 && $pos.parent.isTextblock) {
    return { pos: $pos.after(), replaceEmpty: $pos.parent.content.size === 0 };
  }
  return { pos: $pos.pos, replaceEmpty: false };
}

const holderOf = (state: EditorState, id: number) =>
  key.getState(state)?.find((holder) => holder.id === id);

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
  if (holder.mode === "replace") {
    const at = holder.pos - 1;
    const target = state.doc.nodeAt(at);
    if (target?.type === image) tr.setNodeMarkup(at, undefined, { ...target.attrs, src });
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

function placeholderDom(view: EditorView, id: number, pending: Map<number, Pending>): HTMLElement {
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

export function createImageUpload(host: ImageHost): {
  plugin: Plugin<Holder[]>;
  insert: (view: EditorView, inputs: readonly ImageInput[], target?: ImageTarget) => void;
} {
  const pending = new Map<number, Pending>();
  let counter = 0;

  const release = (id: number) => {
    const item = pending.get(id);
    if (!item) return;
    URL.revokeObjectURL(item.previewUrl);
    pending.delete(id);
  };

  function insert(view: EditorView, inputs: readonly ImageInput[], target: ImageTarget = {}): void {
    if (inputs.length === 0 || !canInsertImages(host)) return;
    const errors: string[] = [];
    const accepted: ImageInput[] = [];
    for (const input of inputs) {
      const error = input.kind === "file" ? imageFileError(input.file) : imageUrlError(input.url);
      if (error) errors.push(error);
      else accepted.push(input);
    }
    if (errors.length > 0) host.notify(errors);

    const replacing = target.replacePos !== undefined;
    const base = anchor(
      view.state,
      replacing ? (target.replacePos ?? 0) + 1 : (target.pos ?? view.state.selection.from),
    );
    let chain = Promise.resolve();
    for (const input of accepted) {
      const holder: Holder = {
        id: (counter += 1),
        mode: replacing ? "replace" : "insert",
        ...base,
      };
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
  }

  const plugin = new Plugin<Holder[]>({
    key,
    state: {
      init: () => [],
      apply(tr, holders) {
        const mapped = holders.map((holder) => ({ ...holder, pos: tr.mapping.map(holder.pos) }));
        const meta = tr.getMeta(key) as Meta | undefined;
        if (!meta) return mapped;
        if ("add" in meta) return [...mapped, meta.add];
        return mapped.filter((holder) => holder.id !== meta.remove);
      },
    },
    props: {
      decorations(state) {
        const holders = (key.getState(state) ?? []).filter((holder) => pending.has(holder.id));
        if (holders.length === 0) return DecorationSet.empty;
        return DecorationSet.create(
          state.doc,
          holders.map((holder) =>
            Decoration.widget(holder.pos, (view) => placeholderDom(view, holder.id, pending), {
              key: `image-upload-${holder.id}`,
              side: holder.id,
              ignoreSelection: true,
              stopEvent: () => true,
              destroy: (node) => unmounts.get(node)?.(),
            }),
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

  return { plugin, insert };
}
