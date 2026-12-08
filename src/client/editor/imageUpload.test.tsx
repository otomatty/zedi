// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { fireEvent, waitFor } from "@testing-library/dom";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEditor,
  imageTargetValid,
  insertImages,
  trackImage,
  untrackImage,
} from "./createEditor";
import { OFFLINE_IMAGE_MESSAGE } from "./imageRules";
import { UPLOAD_FAILED_MESSAGE, type ImageHost } from "./imageUpload";

const editors: Editor[] = [];

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

type Upload = ImageHost["upload"];
interface Deferred {
  file: File;
  signal: AbortSignal;
  progress: (ratio: number | null) => void;
  resolve: (src: string) => void;
  reject: (error: unknown) => void;
}

function setup(content = "<p>先頭</p><p>末尾</p>", overrides: Partial<ImageHost> = {}) {
  const uploads: Deferred[] = [];
  const upload: Upload = (_noteId, file, hooks) =>
    new Promise((resolve, reject) => {
      uploads.push({
        file,
        signal: hooks.signal,
        progress: hooks.onProgress,
        resolve: (src) => resolve({ src }),
        reject,
      });
    });
  const host: ImageHost = {
    noteId: () => "note-1",
    isOnline: () => true,
    notify: vi.fn(),
    upload: vi.fn(upload),
    openInsertDialog: vi.fn(),
    onDragChange: vi.fn(),
    ...overrides,
  };
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({ element, searchTargets: async () => [], images: host });
  editors.push(editor);
  editor.commands.setContent(content);
  const insert = (inputs: unknown[], target?: unknown) =>
    insertImages(editor, inputs as never, target as never);
  return { editor, host, uploads, insert };
}

function nth<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`no item at ${index}`);
  return item;
}
function must<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("expected a value");
  return value;
}

const png = (name = "a.png", size = 10) =>
  new File([new Uint8Array(size)], name, { type: "image/png" });
const fileInput = (file: File, alt = "") => ({ kind: "file" as const, file, alt });

const blocks = (editor: Editor) =>
  editor.state.doc.children.map((node) =>
    node.type.name === "image" ? `image:${node.attrs.src}:${node.attrs.alt}` : node.textContent,
  );
const placeholders = (editor: Editor) =>
  editor.view.dom.querySelectorAll("[data-uploading]").length;

describe("inserting an uploaded image", () => {
  it("keeps the document untouched, with a local preview, until the upload finishes", async () => {
    const { editor, insert, uploads, host } = setup();
    editor.commands.setTextSelection(2);
    insert([fileInput(png("a.png"))]);
    expect(host.upload).toHaveBeenCalledWith("note-1", expect.any(File), expect.anything());
    expect(blocks(editor)).toEqual(["先頭", "末尾"]);
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    expect(editor.view.dom.querySelector("[data-uploading] img")?.getAttribute("src")).toBe(
      "blob:preview",
    );

    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(placeholders(editor)).toBe(0));
    expect(blocks(editor)).toEqual(["先頭", "image:/api/images/u1:", "末尾"]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("shows the progress while uploading", async () => {
    const { editor, insert, uploads } = setup();
    insert([fileInput(png())]);
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    nth(uploads, 0).progress(0.4);
    await waitFor(() =>
      expect(editor.view.dom.querySelector('[role="status"]')?.textContent).toContain("40%"),
    );
  });

  it("uses the alt text from the dialog", async () => {
    const { editor, insert, uploads } = setup();
    insert([fileInput(png(), "渡月橋")]);
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)).toContain("image:/api/images/u1:渡月橋"));
  });

  it("replaces the empty paragraph the slash command left behind", async () => {
    const { editor, insert, uploads } = setup("<p>先頭</p><p></p>");
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    insert([fileInput(png())]);
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)[1]).toBe("image:/api/images/u1:"));
    expect(blocks(editor)).toEqual(["先頭", "image:/api/images/u1:", ""]);
  });

  it("keeps a paragraph to type in after an image placed at the end", async () => {
    const { editor, insert, uploads } = setup("<p>先頭</p>");
    insert([fileInput(png())], { pos: editor.state.doc.content.size });
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)).toEqual(["先頭", "image:/api/images/u1:", ""]));
  });

  it("puts several images in the chosen order even when they finish out of order", async () => {
    const { editor, insert, uploads } = setup();
    editor.commands.setTextSelection(2);
    insert([fileInput(png("1.png")), fileInput(png("2.png"))]);
    await waitFor(() => expect(uploads).toHaveLength(2));
    nth(uploads, 1).resolve("/api/images/second");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(blocks(editor)).toEqual(["先頭", "末尾"]);
    nth(uploads, 0).resolve("/api/images/first");
    await waitFor(() => expect(placeholders(editor)).toBe(0));
    expect(blocks(editor)).toEqual([
      "先頭",
      "image:/api/images/first:",
      "image:/api/images/second:",
      "末尾",
    ]);
  });

  it("follows the position when the text before it changes while uploading", async () => {
    const { editor, insert, uploads } = setup();
    editor.commands.setTextSelection(2);
    insert([fileInput(png())]);
    editor.commands.insertContentAt(0, "<p>新しい段落</p>");
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(placeholders(editor)).toBe(0));
    expect(blocks(editor)).toEqual(["新しい段落", "先頭", "image:/api/images/u1:", "末尾"]);
  });

  it("drops the preview and says why when the upload fails", async () => {
    const { editor, insert, uploads, host } = setup();
    insert([fileInput(png())]);
    nth(uploads, 0).reject(new Error("500"));
    await waitFor(() =>
      expect(host.notify).toHaveBeenCalledExactlyOnceWith([UPLOAD_FAILED_MESSAGE]),
    );
    expect(placeholders(editor)).toBe(0);
    expect(blocks(editor)).toEqual(["先頭", "末尾"]);
  });

  it("stops quietly when the user cancels", async () => {
    const { editor, insert, uploads, host } = setup();
    insert([fileInput(png())]);
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    fireEvent.click(
      must(editor.view.dom.querySelector<HTMLElement>('button[aria-label="アップロードをやめる"]')),
    );
    expect(nth(uploads, 0).signal.aborted).toBe(true);
    expect(placeholders(editor)).toBe(0);
    nth(uploads, 0).reject(new DOMException("aborted", "AbortError"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(blocks(editor)).toEqual(["先頭", "末尾"]);
    expect(host.notify).not.toHaveBeenCalled();
  });

  it("releases the preview of a cancelled upload at once, even behind one still running", async () => {
    const { editor, insert, uploads } = setup();
    const urls = ["blob:a", "blob:b"];
    URL.createObjectURL = vi.fn(() => urls.shift() ?? "blob:x");
    insert([fileInput(png("a.png")), fileInput(png("b.png"))]);
    await waitFor(() => expect(placeholders(editor)).toBe(2));
    const cancel = editor.view.dom.querySelectorAll<HTMLElement>(
      'button[aria-label="アップロードをやめる"]',
    );
    fireEvent.click(nth(Array.from(cancel), 1));
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:b");
    nth(uploads, 0).resolve("/api/images/a");
    nth(uploads, 1).reject(new DOMException("aborted", "AbortError"));
    await waitFor(() =>
      expect(blocks(editor).filter((block) => block.startsWith("image:"))).toEqual([
        "image:/api/images/a:",
      ]),
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it("aborts uploads still running when the editor goes away", async () => {
    const { editor, insert, uploads } = setup();
    insert([fileInput(png())]);
    editor.destroy();
    expect(nth(uploads, 0).signal.aborted).toBe(true);
  });
});

describe("a read-only editor", () => {
  it("takes nothing from the dialog and shows no offline notice", () => {
    const { editor, insert, host } = setup("<p>先頭</p>", { isOnline: () => false });
    editor.setEditable(false);
    insert([{ kind: "url", url: "https://images.example.com/a.jpg", alt: "" }]);
    expect(blocks(editor)).toEqual(["先頭"]);
    expect(host.notify).not.toHaveBeenCalled();
    expect(host.upload).not.toHaveBeenCalled();
  });
});

describe("what may be inserted", () => {
  it("only says the app is offline, and uploads nothing", () => {
    const { editor, insert, host } = setup("<p>a</p>", { isOnline: () => false });
    insert([fileInput(png())]);
    insert([{ kind: "url", url: "https://images.example.com/a.jpg", alt: "" }]);
    expect(host.upload).not.toHaveBeenCalled();
    expect(host.notify).toHaveBeenCalledWith([OFFLINE_IMAGE_MESSAGE]);
    expect(placeholders(editor)).toBe(0);
    expect(blocks(editor)).toEqual(["a"]);
  });

  it("reports each unusable file with its reason and still uploads the usable ones", async () => {
    const { insert, host, uploads } = setup();
    const heic = new File([new Uint8Array(5)], "IMG_2041.HEIC", { type: "image/heic" });
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "panorama.png", {
      type: "image/png",
    });
    insert([fileInput(heic), fileInput(png("ok.png")), fileInput(big)]);
    expect(host.notify).toHaveBeenCalledExactlyOnceWith([
      "IMG_2041.HEIC は使えない形式です。PNG・JPEG・GIF・WebP の画像を選んでください",
      "panorama.png は 10.0 MB あります。10 MB までの画像を選んでください",
    ]);
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(nth(uploads, 0).file.name).toBe("ok.png");
  });

  it("inserts an https URL at once, without uploading, and refuses other schemes", async () => {
    const { editor, insert, host } = setup();
    editor.commands.setTextSelection(2);
    insert([{ kind: "url", url: "https://images.example.com/a.jpg", alt: "橋" }]);
    await waitFor(() =>
      expect(blocks(editor)).toEqual(["先頭", "image:https://images.example.com/a.jpg:橋", "末尾"]),
    );
    expect(host.upload).not.toHaveBeenCalled();
    insert([{ kind: "url", url: "javascript:alert(1)", alt: "" }]);
    expect(host.notify).toHaveBeenCalledTimes(1);
    expect(blocks(editor)).toHaveLength(3);
  });

  it("replaces only the source of an existing image and keeps its alt text", async () => {
    const { editor, insert, uploads } = setup(
      '<p>a</p><img src="https://images.example.com/old.jpg" alt="残す"><p>b</p>',
    );
    insert([fileInput(png())], { replacePos: 3 });
    nth(uploads, 0).resolve("/api/images/new");
    await waitFor(() => expect(blocks(editor)[1]).toBe("image:/api/images/new:残す"));
    expect(blocks(editor)).toHaveLength(3);
  });
});

describe("dropping and pasting", () => {
  const transfer = (files: File[], types = ["Files"]) =>
    ({
      files,
      types,
      items: files.map((file) => ({ kind: "file", type: file.type })),
      getData: () => "",
    }) as never;
  const run = (editor: Editor, prop: "handleDrop" | "handlePaste", event: Event) =>
    editor.view.someProp(prop, (handler) =>
      prop === "handleDrop"
        ? (handler as (...a: unknown[]) => boolean)(editor.view, event, null, false)
        : (handler as (...a: unknown[]) => boolean)(editor.view, event, null),
    );
  const drop = (files: File[], editor: Editor) => {
    const event = Object.assign(new Event("drop", { cancelable: true }), {
      dataTransfer: transfer(files),
      clientX: 0,
      clientY: 0,
    });
    editor.view.posAtCoords = () => ({ pos: 2, inside: -1 });
    return { event, handled: run(editor, "handleDrop", event) };
  };
  const paste = (files: File[], editor: Editor) => {
    const event = Object.assign(new Event("paste", { cancelable: true }), {
      clipboardData: transfer(files),
    });
    return { event, handled: run(editor, "handlePaste", event) };
  };

  it("uploads dropped image files at the drop position, several at once", async () => {
    const { editor, uploads } = setup();
    const { event, handled } = drop([png("1.png"), png("2.png")], editor);
    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(uploads).toHaveLength(2));
  });

  it("leaves dropped non-image files to ProseMirror", () => {
    const { editor, host } = setup();
    const pdf = new File([new Uint8Array(3)], "a.pdf", { type: "application/pdf" });
    const { event, handled } = drop([pdf], editor);
    expect(handled).toBeFalsy();
    expect(event.defaultPrevented).toBe(false);
    expect(host.notify).not.toHaveBeenCalled();
  });

  it("uploads a pasted image and leaves a pasted text alone", async () => {
    const { editor, uploads } = setup();
    expect(paste([png()], editor).handled).toBe(true);
    await waitFor(() => expect(uploads).toHaveLength(1));
    const text = paste([], editor);
    expect(text.handled).toBeFalsy();
    expect(text.event.defaultPrevented).toBe(false);
  });

  it("says it is offline for a dropped or pasted image, and uploads nothing", () => {
    const { editor, host } = setup("<p>a</p>", { isOnline: () => false });
    expect(drop([png()], editor).handled).toBe(true);
    expect(paste([png()], editor).handled).toBe(true);
    expect(host.notify).toHaveBeenCalledTimes(2);
    expect(host.upload).not.toHaveBeenCalled();
  });

  it("does nothing for readers", () => {
    const { editor, host } = setup();
    editor.setEditable(false);
    expect(drop([png()], editor).handled).toBeFalsy();
    expect(paste([png()], editor).handled).toBeFalsy();
    expect(host.upload).not.toHaveBeenCalled();
  });

  it("tells the host while image files are dragged over the editor", () => {
    const { editor, host } = setup();
    const over = (type: string, data: unknown) =>
      editor.view.dom.dispatchEvent(
        Object.assign(new Event(type, { bubbles: true, cancelable: true }), data),
      );
    over("dragenter", { dataTransfer: transfer([png()]) });
    expect(host.onDragChange).toHaveBeenLastCalledWith(true);
    over("dragleave", { relatedTarget: null });
    expect(host.onDragChange).toHaveBeenLastCalledWith(false);
    over("dragenter", { dataTransfer: transfer([png()]) });
    over("dragleave", { relatedTarget: must(editor.view.dom.firstChild) });
    expect(host.onDragChange).toHaveBeenLastCalledWith(true);
  });

  it("ignores dragged text and non-image files", () => {
    const { editor, host } = setup();
    const event = Object.assign(new Event("dragenter", { bubbles: true }), {
      dataTransfer: { types: ["text/plain"], items: [] },
    });
    editor.view.dom.dispatchEvent(event);
    editor.view.dom.dispatchEvent(
      Object.assign(new Event("dragenter", { bubbles: true }), {
        dataTransfer: {
          types: ["Files"],
          items: [{ kind: "file", type: "application/pdf" }],
        },
      }),
    );
    expect(host.onDragChange).not.toHaveBeenCalled();
  });
});

describe("where the image goes", () => {
  it("keeps an empty paragraph when the image is dropped on the boundary after it", async () => {
    const { editor, insert, uploads } = setup("<p></p><p>x</p>");
    insert([fileInput(png())], { pos: 2 });
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)).toEqual(["", "image:/api/images/u1:", "x"]));
  });

  it("keeps the text of a non-empty paragraph and goes after it", async () => {
    const { editor, insert, uploads } = setup("<p>先頭</p><p>末尾</p>");
    insert([fileInput(png())], { pos: 2 });
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)).toEqual(["先頭", "image:/api/images/u1:", "末尾"]));
  });

  it("leaves the image alone when replacing a node that is no longer an image", async () => {
    const { editor, insert, uploads } = setup(
      '<p>a</p><img src="/api/images/old" alt="古い"><p>b</p>',
    );
    insert([fileInput(png())], { replacePos: 3 });
    editor.commands.deleteRange({ from: 3, to: 4 });
    nth(uploads, 0).resolve("/api/images/new");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(blocks(editor)).toEqual(["a", "b"]);
  });
});

describe("replacing while the document changes", () => {
  const OLD = '<p>a</p><img src="/api/images/old" alt="古い"><p>b</p>';
  const NEW = { type: "image", attrs: { src: "/api/images/other", alt: "別" } };

  it("replaces only the original image when another image lands right after it", async () => {
    const { editor, insert, uploads } = setup(OLD);
    insert([fileInput(png())], { replacePos: 3 });
    editor.commands.insertContentAt(4, NEW);
    expect(blocks(editor)).toEqual([
      "a",
      "image:/api/images/old:古い",
      "image:/api/images/other:別",
      "b",
    ]);
    nth(uploads, 0).resolve("/api/images/new");
    await waitFor(() => expect(blocks(editor)[1]).toBe("image:/api/images/new:古い"));
    expect(blocks(editor)).toEqual([
      "a",
      "image:/api/images/new:古い",
      "image:/api/images/other:別",
      "b",
    ]);
  });

  it("adds nothing, and drops the preview, when the original image is deleted mid-upload", async () => {
    const { editor, insert, uploads } = setup(OLD);
    insert([fileInput(png())], { replacePos: 3 });
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    editor.commands.deleteRange({ from: 3, to: 4 });
    await waitFor(() => expect(placeholders(editor)).toBe(0));
    nth(uploads, 0).resolve("/api/images/new");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(blocks(editor)).toEqual(["a", "b"]);
  });

  it("follows a tracked image through edits before it, and stops when it is deleted", () => {
    const { editor } = setup(OLD);
    const id = must(trackImage(editor, 3));
    editor.commands.insertContentAt(1, "xx");
    expect(imageTargetValid(editor, id)).toBe(true);
    editor.commands.deleteRange({ from: 5, to: 6 });
    expect(imageTargetValid(editor, id)).toBe(false);
    untrackImage(editor, id);
  });

  it("replaces the tracked image, wherever it moved to", async () => {
    const { editor, insert, uploads } = setup(OLD);
    const id = must(trackImage(editor, 3));
    editor.commands.insertContentAt(1, "xx");
    expect(insert([fileInput(png())], { replaceId: id })).toBe(true);
    nth(uploads, 0).resolve("/api/images/new");
    await waitFor(() => expect(blocks(editor)[1]).toBe("image:/api/images/new:古い"));
  });

  it("keeps tracking the other image after one is released", () => {
    const { editor, insert } = setup(
      '<p>a</p><img src="/api/images/old" alt="古い"><img src="/api/images/two" alt="二">',
    );
    const first = must(trackImage(editor, 3));
    const second = must(trackImage(editor, 4));
    expect(second).not.toBe(first);
    untrackImage(editor, first);
    expect(imageTargetValid(editor, first)).toBe(false);
    expect(imageTargetValid(editor, second)).toBe(true);
    expect(insert([fileInput(png())], { replaceId: first })).toBe(false);
  });

  it("does not move a replacement onto a copy of the same node after the original is deleted", async () => {
    const { editor, insert, uploads } = setup(OLD);
    const id = must(trackImage(editor, 3));
    const original = must(editor.state.doc.nodeAt(3));
    const end = editor.state.doc.content.size;
    editor.view.dispatch(editor.state.tr.replace(end, end, editor.state.doc.slice(3, 4)));
    expect(editor.state.doc.nodeAt(end)).toBe(original);
    expect(insert([fileInput(png())], { replaceId: id })).toBe(true);

    editor.commands.deleteRange({ from: 3, to: 4 });
    expect(blocks(editor)).toEqual(["a", "b", "image:/api/images/old:古い", ""]);
    expect(imageTargetValid(editor, id)).toBe(false);
    nth(uploads, 0).resolve("/api/images/new");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(blocks(editor)).toEqual(["a", "b", "image:/api/images/old:古い", ""]);
  });

  it("does not track anything but an image", () => {
    const { editor, insert } = setup(OLD);
    expect(trackImage(editor, 0)).toBeNull();
    expect(trackImage(editor, editor.state.doc.content.size)).toBeNull();
    expect(insert([fileInput(png())], { replacePos: 0 })).toBe(false);
  });

  it("stays valid when only the image's own attributes change", () => {
    const { editor } = setup(OLD);
    const id = must(trackImage(editor, 3));
    editor.view.dispatch(editor.state.tr.setNodeMarkup(3, undefined, { src: "/api/images/x" }));
    expect(imageTargetValid(editor, id)).toBe(true);
  });

  it("reports an empty or offline insert as handled", () => {
    const { insert } = setup(OLD, { isOnline: () => false });
    expect(insert([fileInput(png())], { replacePos: 3 })).toBe(true);
    expect(insert([])).toBe(true);
  });

  it("does nothing when the tracked image is already gone", () => {
    const { editor, insert, host } = setup(OLD);
    const id = must(trackImage(editor, 3));
    editor.commands.deleteRange({ from: 3, to: 4 });
    expect(insert([fileInput(png())], { replaceId: id })).toBe(false);
    expect(host.upload).not.toHaveBeenCalled();
  });
});

describe("replacing when the tracked image is dragged", () => {
  const OLD = '<p>a</p><img src="/api/images/old" alt="古い"><p>b</p>';

  it("replaces the image at its destination when the tracked image is dragged elsewhere", async () => {
    const { editor, insert, uploads } = setup(OLD);
    const id = must(trackImage(editor, 3));
    const image = must(editor.state.doc.nodeAt(3));
    expect(insert([fileInput(png())], { replaceId: id })).toBe(true);

    const tr = editor.state.tr.delete(3, 4);
    const at = tr.doc.content.size;
    tr.insert(at, image).setMeta("uiEvent", "drop");
    tr.setSelection(NodeSelection.create(tr.doc, at));
    editor.view.dispatch(tr);
    expect(blocks(editor)).toEqual(["a", "b", "image:/api/images/old:古い", ""]);
    expect(imageTargetValid(editor, id)).toBe(true);

    nth(uploads, 0).resolve("/api/images/new");
    await waitFor(() =>
      expect(blocks(editor)).toEqual(["a", "b", "image:/api/images/new:古い", ""]),
    );
  });

  it("replaces the dragged original, not an earlier copy of the same node", async () => {
    const { editor, insert, uploads } = setup(OLD);
    const image = must(editor.state.doc.nodeAt(3));
    editor.view.dispatch(editor.state.tr.insert(0, image).setMeta("uiEvent", "paste"));
    const originalAt = 3 + image.nodeSize;
    expect(editor.state.doc.nodeAt(originalAt)).toBe(image);
    const id = must(trackImage(editor, originalAt));
    expect(insert([fileInput(png())], { replaceId: id })).toBe(true);

    const tr = editor.state.tr.delete(originalAt, originalAt + image.nodeSize);
    const at = tr.doc.content.size;
    tr.insert(at, image).setMeta("uiEvent", "drop");
    tr.setSelection(NodeSelection.create(tr.doc, at));
    editor.view.dispatch(tr);
    expect(blocks(editor)).toEqual([
      "image:/api/images/old:古い",
      "a",
      "b",
      "image:/api/images/old:古い",
      "",
    ]);

    nth(uploads, 0).resolve("/api/images/new");
    await waitFor(() =>
      expect(blocks(editor)).toEqual([
        "image:/api/images/old:古い",
        "a",
        "b",
        "image:/api/images/new:古い",
        "",
      ]),
    );
  });

  it("stops following when a drop does not select the tracked node", () => {
    const { editor } = setup(OLD);
    const id = must(trackImage(editor, 3));
    const image = must(editor.state.doc.nodeAt(3));
    const tr = editor.state.tr.delete(3, 4);
    tr.insert(tr.doc.content.size, image).setMeta("uiEvent", "drop");
    editor.view.dispatch(tr);
    expect(imageTargetValid(editor, id)).toBe(false);
  });

  it("does not replace anything when the original is deleted after a paste of the same image", async () => {
    const { editor, insert, uploads } = setup(OLD);
    const id = must(trackImage(editor, 3));
    const image = must(editor.state.doc.nodeAt(3));
    const end = editor.state.doc.content.size;
    editor.view.dispatch(editor.state.tr.insert(end, image).setMeta("uiEvent", "paste"));
    expect(insert([fileInput(png())], { replaceId: id })).toBe(true);

    editor.view.dispatch(editor.state.tr.delete(3, 4));
    expect(imageTargetValid(editor, id)).toBe(false);
    nth(uploads, 0).resolve("/api/images/new");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(blocks(editor)).toEqual(["a", "b", "image:/api/images/old:古い", ""]);
  });
});

describe("the upload placeholder", () => {
  it("is a read-only editor-image block marked as uploading", async () => {
    const { editor, insert } = setup();
    insert([fileInput(png())]);
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    const dom = must(
      editor.view.dom.querySelector<HTMLElement>('.editor-image[data-uploading=""]'),
    );
    expect(dom.contentEditable).toBe("false");
  });

  it("does not let the editor handle clicks inside it", async () => {
    const { editor, insert } = setup();
    insert([fileInput(png())]);
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    must(editor.view.dom.querySelector("[data-uploading] img")).dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
  });

  it("tolerates late progress after the upload is done, and empties the removed block", async () => {
    const { editor, insert, uploads } = setup();
    insert([fileInput(png())]);
    await waitFor(() => expect(placeholders(editor)).toBe(1));
    const dom = must(editor.view.dom.querySelector<HTMLElement>("[data-uploading]"));
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(placeholders(editor)).toBe(0));
    expect(() => nth(uploads, 0).progress(0.9)).not.toThrow();
    expect(dom.childElementCount).toBe(0);
  });
});

describe("dragging and dropping, in detail", () => {
  const dragEvent = (type: string, data: Record<string, unknown>) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), data);
  const filesOf = (items: unknown) => ({ types: ["Files"], items });

  it("tells the host on dragover too, and keeps the default that allows dropping", () => {
    const { editor, host } = setup();
    const event = dragEvent("dragover", {
      dataTransfer: filesOf([{ kind: "file", type: "image/png" }]),
    });
    editor.view.dom.dispatchEvent(event);
    expect(host.onDragChange).toHaveBeenLastCalledWith(true);
    expect(event.defaultPrevented).toBe(true);
  });

  it("allows dropping on dragenter as well", () => {
    const { editor } = setup();
    const event = dragEvent("dragenter", { dataTransfer: filesOf([]) });
    editor.view.dom.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("does not light up the drop area for readers", () => {
    const { editor, host } = setup();
    editor.setEditable(false);
    for (const type of ["dragenter", "dragover"]) {
      editor.view.dom.dispatchEvent(
        dragEvent(type, { dataTransfer: filesOf([{ kind: "file", type: "image/png" }]) }),
      );
    }
    expect(host.onDragChange).not.toHaveBeenCalled();
  });

  it("treats files whose type is not known yet, or hidden items, as possible images", () => {
    const { editor, host } = setup();
    const enter = (items: unknown) =>
      editor.view.dom.dispatchEvent(dragEvent("dragenter", { dataTransfer: filesOf(items) }));
    enter([{ kind: "file", type: "" }]);
    expect(host.onDragChange).toHaveBeenCalledTimes(1);
    enter(undefined);
    expect(host.onDragChange).toHaveBeenCalledTimes(2);
    enter([]);
    expect(host.onDragChange).toHaveBeenCalledTimes(3);
  });

  it("lights up when any one of several dragged files is an image", () => {
    const { editor, host } = setup();
    editor.view.dom.dispatchEvent(
      dragEvent("dragenter", {
        dataTransfer: filesOf([
          { kind: "file", type: "application/pdf" },
          { kind: "file", type: "image/png" },
        ]),
      }),
    );
    expect(host.onDragChange).toHaveBeenCalledWith(true);
  });

  it("ignores dragged non-file items even if their type looks like an image", () => {
    const { editor, host } = setup();
    editor.view.dom.dispatchEvent(
      dragEvent("dragenter", { dataTransfer: filesOf([{ kind: "string", type: "image/png" }]) }),
    );
    editor.view.dom.dispatchEvent(
      dragEvent("dragenter", { dataTransfer: filesOf([{ kind: "file", type: "text/plain" }]) }),
    );
    expect(host.onDragChange).not.toHaveBeenCalled();
  });

  it("switches the drop area off when a drag ends", () => {
    const { editor, host } = setup();
    editor.view.dom.dispatchEvent(dragEvent("dragend", {}));
    expect(host.onDragChange).toHaveBeenLastCalledWith(false);
  });

  it("lets ProseMirror finish its own drag bookkeeping after a drag ends", async () => {
    const { editor } = setup();
    (editor.view as unknown as { dragging: unknown }).dragging = { slice: null, move: false };
    editor.view.dom.dispatchEvent(dragEvent("dragend", {}));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect((editor.view as unknown as { dragging: unknown }).dragging).toBeNull();
  });

  it("works for a host that does not watch drags", async () => {
    const { editor } = setup(undefined, { onDragChange: undefined });
    const dom = editor.view.dom;
    const files = [{ kind: "file", type: "image/png" }];
    expect(() => {
      dom.dispatchEvent(dragEvent("dragenter", { dataTransfer: filesOf(files) }));
      dom.dispatchEvent(dragEvent("dragover", { dataTransfer: filesOf(files) }));
      dom.dispatchEvent(dragEvent("dragleave", { relatedTarget: null }));
      dom.dispatchEvent(dragEvent("dragend", {}));
      const drop = dragEvent("drop", {
        dataTransfer: { files: [png()], types: ["Files"], items: [], getData: () => "" },
        clientX: 0,
        clientY: 0,
      });
      editor.view.posAtCoords = () => ({ pos: 2, inside: -1 });
      dom.dispatchEvent(drop);
    }).not.toThrow();
  });
});

describe("dropping images, in detail", () => {
  const dragEvent = (type: string, data: Record<string, unknown>) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), data);

  const dropAt = (editor: Editor, files: File[], at: { pos: number } | null) => {
    const coords = vi.fn(() => (at ? { pos: at.pos, inside: -1 } : null));
    editor.view.posAtCoords = coords as never;
    const event = dragEvent("drop", {
      dataTransfer: { files, types: ["Files"], items: [], getData: () => "" },
      clientX: 11,
      clientY: 22,
    });
    editor.view.dom.dispatchEvent(event);
    return { coords, event };
  };

  it("switches the drop area off on drop and puts the image where it was dropped", async () => {
    const { editor, uploads, host } = setup();
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    const { coords } = dropAt(editor, [png()], { pos: 2 });
    expect(coords).toHaveBeenCalledWith({ left: 11, top: 22 });
    expect(host.onDragChange).toHaveBeenLastCalledWith(false);
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)).toEqual(["先頭", "image:/api/images/u1:", "末尾"]));
  });

  it("falls back to the cursor when the drop position is unknown", async () => {
    const { editor, uploads } = setup();
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.view.posAtCoords = () => null;
    editor.view.someProp("handleDrop", (handler) =>
      (handler as (...a: unknown[]) => boolean)(
        editor.view,
        Object.assign(new Event("drop", { cancelable: true }), {
          dataTransfer: { files: [png()], types: ["Files"], items: [] },
          clientX: 0,
          clientY: 0,
        }),
        null,
        false,
      ),
    );
    nth(uploads, 0).resolve("/api/images/u1");
    await waitFor(() => expect(blocks(editor)).toContain("image:/api/images/u1:"));
    expect(blocks(editor).indexOf("image:/api/images/u1:")).toBe(2);
  });

  it("leaves a drop without data, and a paste without a clipboard, to ProseMirror", () => {
    const { editor, host } = setup();
    const drop = dragEvent("drop", { clientX: 0, clientY: 0 });
    editor.view.dom.dispatchEvent(drop);
    const paste = dragEvent("paste", {});
    editor.view.dom.dispatchEvent(paste);
    expect(host.upload).not.toHaveBeenCalled();
  });

  it("does not take over moving text inside the editor", () => {
    const { editor, host } = setup();
    const handled = editor.view.someProp("handleDrop", (handler) =>
      (handler as (...a: unknown[]) => boolean)(
        editor.view,
        Object.assign(new Event("drop", { cancelable: true }), {
          dataTransfer: { files: [png()], types: ["Files"], items: [], getData: () => "" },
        }),
        null,
        true,
      ),
    );
    expect(handled).toBeFalsy();
    expect(host.upload).not.toHaveBeenCalled();
  });

  it("sends dropped and pasted images with empty alt text", async () => {
    const { editor, uploads } = setup();
    dropAt(editor, [png()], { pos: 2 });
    nth(uploads, 0).resolve("/api/images/d");
    await waitFor(() => expect(blocks(editor)).toContain("image:/api/images/d:"));
    editor.view.dom.dispatchEvent(
      Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
        clipboardData: { files: [png()], types: ["Files"], items: [], getData: () => "" },
      }),
    );
    nth(uploads, 1).resolve("/api/images/p");
    await waitFor(() => expect(blocks(editor)).toContain("image:/api/images/p:"));
  });
});
