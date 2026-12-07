// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { waitFor } from "@testing-library/dom";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEditor, imageTargetValid, insertImages, trackImage } from "./createEditor";
import type { ImageHost } from "./imageUpload";

const editors: Editor[] = [];

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

function connect(a: Y.Doc, b: Y.Doc): void {
  a.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin !== "remote") Y.applyUpdate(b, update, "remote");
  });
  b.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin !== "remote") Y.applyUpdate(a, update, "remote");
  });
}

function setup() {
  const uploads: Array<(src: string) => void> = [];
  const host: ImageHost = {
    noteId: () => "note-1",
    isOnline: () => true,
    notify: vi.fn(),
    upload: vi.fn(
      () =>
        new Promise<{ src: string }>((resolve) => {
          uploads.push((src) => resolve({ src }));
        }),
    ),
    openInsertDialog: vi.fn(),
  };
  const docs = [new Y.Doc(), new Y.Doc()] as const;
  connect(docs[0], docs[1]);
  const [mine, theirs] = docs.map((doc, index) => {
    const element = document.createElement("div");
    document.body.append(element);
    const editor = createEditor({
      element,
      collaboration: {
        doc,
        provider: { awareness: new Awareness(doc) },
        user: { name: `u${index}`, color: "#000000" },
        carets: "off",
      },
      searchTargets: async () => [],
      images: host,
    });
    editors.push(editor);
    return editor;
  }) as [Editor, Editor];
  mine.commands.setContent('<p>a</p><img src="/api/images/old" alt="古い"><p>b</p>');
  return { mine, theirs, docs, uploads };
}

const fileInput = () => ({
  kind: "file" as const,
  file: new File([new Uint8Array(10)], "a.png", { type: "image/png" }),
  alt: "",
});

const blocks = (editor: Editor) =>
  editor.state.doc.children.map((node) =>
    node.type.name === "image" ? `image:${node.attrs.src}:${node.attrs.alt}` : node.textContent,
  );

const imagePos = (editor: Editor) => {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "image") found = pos;
    return false;
  });
  return found;
};

// 相手が段落の中身を書き換える(y-tiptap は変わった子の範囲をまとめて置き換える)。
const editParagraphs = (theirs: Editor, doc: Y.Doc, texts: Record<number, string>) => {
  doc.transact(() => {
    const fragment = doc.getXmlFragment("default");
    for (const [index, text] of Object.entries(texts)) {
      const paragraph = fragment.get(Number(index)) as Y.XmlElement;
      const run = paragraph.get(0) as Y.XmlText;
      run.delete(0, run.length);
      run.insert(0, text);
    }
  });
  expect(theirs.state.doc.child(0).textContent).toBe(texts[0] ?? "a");
};

describe("replacing an image while collaborators edit around it", () => {
  it("still replaces the image when one remote update changes the paragraphs on both sides", async () => {
    const { mine, theirs, docs, uploads } = setup();
    expect(blocks(theirs)).toEqual(["a", "image:/api/images/old:古い", "b"]);
    const id = trackImage(mine, imagePos(mine));
    expect(id).not.toBeNull();
    expect(insertImages(mine, [fileInput()], { replaceId: id as number })).toBe(true);

    editParagraphs(theirs, docs[1], { 0: "前", 2: "後" });
    expect(blocks(mine)).toEqual(["前", "image:/api/images/old:古い", "後"]);
    expect(imageTargetValid(mine, id as number)).toBe(true);

    uploads[0]?.("/api/images/new");
    await waitFor(() => expect(blocks(mine)).toEqual(["前", "image:/api/images/new:古い", "後"]));
  });

  it("follows the image when only the paragraph before it changes", async () => {
    const { mine, theirs, docs, uploads } = setup();
    insertImages(mine, [fileInput()], { replacePos: imagePos(mine) });
    editParagraphs(theirs, docs[1], { 0: "前だけ" });
    uploads[0]?.("/api/images/new");
    await waitFor(() =>
      expect(blocks(mine)).toEqual(["前だけ", "image:/api/images/new:古い", "b"]),
    );
  });

  it("keeps following after the image's own alt text was changed, then both neighbours change", async () => {
    const { mine, theirs, docs, uploads } = setup();
    const id = trackImage(mine, imagePos(mine)) as number;
    const at = imagePos(mine);
    mine.view.dispatch(
      mine.state.tr.setNodeMarkup(at, undefined, { src: "/api/images/old", alt: "自分で変えた" }),
    );
    expect(imageTargetValid(mine, id)).toBe(true);

    editParagraphs(theirs, docs[1], { 0: "前", 2: "後" });
    expect(imageTargetValid(mine, id)).toBe(true);
    insertImages(mine, [fileInput()], { replaceId: id });
    uploads[0]?.("/api/images/new");
    await waitFor(() =>
      expect(blocks(mine)).toEqual(["前", "image:/api/images/new:自分で変えた", "後"]),
    );
  });

  it("invalidates the target when a collaborator deletes the image", () => {
    const { mine, theirs, docs } = setup();
    const id = trackImage(mine, imagePos(mine)) as number;
    docs[1].transact(() => docs[1].getXmlFragment("default").delete(1, 1));
    expect(blocks(theirs)).toEqual(["a", "b"]);
    expect(imageTargetValid(mine, id)).toBe(false);
  });
});
