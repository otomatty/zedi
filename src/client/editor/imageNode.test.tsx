// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { fireEvent, waitFor } from "@testing-library/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor } from "./createEditor";
import { ImageNode } from "./imageNode";
import type { ImageHost } from "./imageUpload";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

function host(overrides: Partial<ImageHost> = {}): ImageHost {
  return {
    noteId: () => "n1",
    isOnline: () => true,
    notify: vi.fn(),
    upload: vi.fn(),
    openInsertDialog: vi.fn(),
    ...overrides,
  };
}

function mount(content: string, images?: ImageHost): Editor {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({ element, searchTargets: async () => [], images });
  editors.push(editor);
  editor.commands.setContent(content);
  return editor;
}

function fail(name: string): never {
  throw new Error(`no ${name}`);
}

function must<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("expected a value");
  return value;
}

function first<T>(items: readonly T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error("expected an item");
  return item;
}

const imageNodes = (editor: Editor) => {
  const found: { src: unknown; alt: unknown; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "image") found.push({ ...node.attrs, pos } as never);
  });
  return found;
};

describe("image node", () => {
  it("reads https and uploaded-image sources, with their alt text, from HTML", () => {
    const editor = mount(
      '<p>a</p><img src="https://images.example.com/a.jpg" alt="橋"><img src="/api/images/abc-123">',
    );
    expect(imageNodes(editor).map(({ src, alt }) => [src, alt])).toEqual([
      ["https://images.example.com/a.jpg", "橋"],
      ["/api/images/abc-123", ""],
    ]);
  });

  it.each([
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "http://images.example.com/a.jpg",
    "blob:https://zedi.test/1",
    "//evil.example.com/a.png",
  ])("keeps %s out of the document when HTML is pasted", (src) => {
    const editor = mount(`<p>a</p><img src="${src}" alt="x">`);
    expect(imageNodes(editor)).toEqual([]);
  });

  it("serialises to an img element with src and alt", () => {
    const editor = mount('<img src="https://images.example.com/a.jpg" alt="橋">');
    const img = new DOMParser().parseFromString(editor.getHTML(), "text/html").querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://images.example.com/a.jpg");
    expect(img?.getAttribute("alt")).toBe("橋");
  });

  it("does not load a source that bypassed parsing, such as one from a collaborator", () => {
    const editor = mount("<p>a</p>");
    const node = editor.schema.nodes.image?.create({ src: "javascript:alert(1)", alt: "" });
    if (!node) throw new Error("no image node");
    editor.view.dispatch(editor.state.tr.insert(editor.state.doc.content.size, node));
    expect(editor.view.dom.querySelector("img")?.hasAttribute("src")).toBe(false);
  });
});

describe("image toolbar in the editor", () => {
  const SRC = '<img src="https://images.example.com/a.jpg" alt="元">';
  const select = (editor: Editor) =>
    editor.commands.setNodeSelection(first(imageNodes(editor)).pos);
  const toolbar = (editor: Editor) => editor.view.dom.querySelector('[role="toolbar"]');
  const button = (editor: Editor, name: string) =>
    editor.view.dom.querySelector<HTMLElement>(`button[aria-label="${name}"]`) ?? fail(name);

  it("shows only for the selected image", async () => {
    const editor = mount(`<p>a</p>${SRC}`);
    expect(toolbar(editor)).toBeNull();
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    editor.commands.setTextSelection(1);
    await waitFor(() => expect(toolbar(editor)).toBeNull());
  });

  it("is not offered to readers", async () => {
    const editor = mount(SRC);
    editor.setEditable(false);
    select(editor);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(toolbar(editor)).toBeNull();
  });

  it("deletes the image", async () => {
    const editor = mount(`<p>a</p>${SRC}<p>b</p>`);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    fireEvent.click(button(editor, "削除"));
    expect(imageNodes(editor)).toEqual([]);
    expect(editor.getText()).toContain("a");
    expect(editor.getText()).toContain("b");
  });

  it("saves the alt text into the node and keeps the source", async () => {
    const editor = mount(SRC);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    fireEvent.click(button(editor, "代替テキスト"));
    const input = await waitFor(() => {
      const field = editor.view.dom.querySelector<HTMLInputElement>(".alt-pop input");
      expect(field).not.toBeNull();
      return field as HTMLInputElement;
    });
    input.value = "新しい説明";
    fireEvent.input(input);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(imageNodes(editor).map(({ src, alt }) => [src, alt])).toEqual([
      ["https://images.example.com/a.jpg", "新しい説明"],
    ]);
  });

  it("asks to replace the image at its position", async () => {
    const images = host();
    const editor = mount(`<p>a</p>${SRC}`, images);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    fireEvent.click(button(editor, "置き換え"));
    expect(images.openInsertDialog).toHaveBeenCalledExactlyOnceWith(first(imageNodes(editor)).pos);
  });
});

describe("image block in the editor", () => {
  const SRC = '<img src="https://images.example.com/a.jpg" alt="元">';
  const select = (editor: Editor) =>
    editor.commands.setNodeSelection(first(imageNodes(editor)).pos);
  const block = (editor: Editor) =>
    editor.view.dom.querySelector<HTMLElement>(".editor-image") ?? fail("image block");
  const toolbar = (editor: Editor) => editor.view.dom.querySelector('[role="toolbar"]');

  it("shows the picture with its alt text, as read-only content", () => {
    const editor = mount(SRC);
    const img = block(editor).querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://images.example.com/a.jpg");
    expect(img?.alt).toBe("元");
    expect(block(editor).contentEditable).toBe("false");
  });

  it("marks the block as selected only while it is the selection", () => {
    const editor = mount(`<p>a</p>${SRC}`);
    editor.commands.setTextSelection(1);
    expect(block(editor).hasAttribute("data-selected")).toBe(false);
    select(editor);
    expect(block(editor).hasAttribute("data-selected")).toBe(true);
    editor.commands.setTextSelection(1);
    expect(block(editor).hasAttribute("data-selected")).toBe(false);
  });

  it("follows a change of the alt text or the source in place", () => {
    const editor = mount(SRC);
    const before = block(editor);
    const at = first(imageNodes(editor)).pos;
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(at, undefined, { src: "/api/images/x", alt: "新" }),
    );
    expect(block(editor)).toBe(before);
    expect(before.querySelector("img")?.getAttribute("src")).toBe("/api/images/x");
    expect(before.querySelector("img")?.alt).toBe("新");
  });

  it("shows the toolbar when a selected image becomes editable, and hides it when it stops", async () => {
    const editor = mount(SRC);
    editor.setEditable(false);
    select(editor);
    editor.setEditable(true);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    editor.setEditable(false);
    await waitFor(() => expect(toolbar(editor)).toBeNull());
  });

  it("keeps the toolbar when the document changes but editability does not", async () => {
    const editor = mount(`<p>a</p>${SRC}`);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    editor.view.dispatch(editor.state.tr.insertText("x", 1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(toolbar(editor)).not.toBeNull();
  });

  it("does not let the editor take clicks meant for the toolbar", async () => {
    const editor = mount(`<p>a</p>${SRC}`);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    must(toolbar(editor)).dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    expect(first(imageNodes(editor)).pos).toBeGreaterThan(0);
    expect(editor.state.selection.constructor.name).toBe("NodeSelection");
  });

  it("stops listening and removes the toolbar when the editor is destroyed", async () => {
    const editor = mount(SRC);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    const off = vi.spyOn(editor, "off");
    editor.destroy();
    expect(off).toHaveBeenCalledWith("update", expect.any(Function));
  });

  it("ignores img elements without a usable src and keeps an empty alt when none is given", () => {
    const editor = mount('<img alt="no src"><img src="/api/images/a">');
    expect(imageNodes(editor).map(({ src, alt }) => [src, alt])).toEqual([["/api/images/a", ""]]);
  });

  it("is a block that is selected as a whole and can be dragged", () => {
    const editor = mount(SRC);
    const spec = editor.schema.nodes.image;
    expect(spec?.isBlock).toBe(true);
    expect(spec?.isAtom).toBe(true);
    expect(spec?.spec.selectable).toBe(true);
    expect(spec?.spec.draggable).toBe(true);
  });
});

describe("image block edits in the editor", () => {
  const SRC = '<img src="https://images.example.com/a.jpg" alt="元">';
  const select = (editor: Editor) =>
    editor.commands.setNodeSelection(first(imageNodes(editor)).pos);
  const block = (editor: Editor) =>
    editor.view.dom.querySelector<HTMLElement>(".editor-image") ?? fail("image block");
  const toolbar = (editor: Editor) => editor.view.dom.querySelector('[role="toolbar"]');

  const replaceNode = (editor: Editor, attrs: Record<string, unknown>) =>
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(first(imageNodes(editor)).pos, undefined, attrs),
    );

  it("marks the selected block with an empty data-selected attribute", () => {
    const editor = mount(`<p>a</p>${SRC}`);
    select(editor);
    expect(block(editor).getAttribute("data-selected")).toBe("");
  });

  it("treats a missing alt text as empty in both the picture and the toolbar", async () => {
    const editor = mount(SRC);
    replaceNode(editor, { src: "https://images.example.com/a.jpg", alt: null });
    expect(block(editor).querySelector("img")?.getAttribute("alt")).toBe("");
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    fireEvent.click(
      editor.view.dom.querySelector<HTMLElement>('button[aria-label="代替テキスト"]') ??
        fail("alt button"),
    );
    const field = await waitFor(() => {
      const input = editor.view.dom.querySelector<HTMLInputElement>(".alt-pop input");
      expect(input).not.toBeNull();
      return input as HTMLInputElement;
    });
    expect(field.value).toBe("");
  });

  it("offers the saved alt text in the toolbar", async () => {
    const editor = mount(SRC);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    fireEvent.click(
      editor.view.dom.querySelector<HTMLElement>('button[aria-label="代替テキスト"]') ??
        fail("alt button"),
    );
    await waitFor(() =>
      expect(editor.view.dom.querySelector<HTMLInputElement>(".alt-pop input")?.value).toBe("元"),
    );
  });

  it("drops the source when a collaborator swaps in an unsafe one", () => {
    const editor = mount(SRC);
    replaceNode(editor, { src: "javascript:alert(1)", alt: "" });
    expect(block(editor).querySelector("img")?.hasAttribute("src")).toBe(false);
  });

  it("leaves the editor to rebuild the block when the node turns into another kind", () => {
    const editor = mount(SRC);
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(first(imageNodes(editor)).pos, editor.schema.nodes.paragraph),
    );
    expect(editor.view.dom.querySelector(".editor-image")).toBeNull();
    expect(editor.view.dom.querySelector("p")).not.toBeNull();
  });

  it("does not rebuild the block when the toolbar changes its own DOM", async () => {
    const editor = mount(`<p>a</p>${SRC}`);
    select(editor);
    await waitFor(() => expect(toolbar(editor)).not.toBeNull());
    const before = block(editor);
    fireEvent.click(
      editor.view.dom.querySelector<HTMLElement>('button[aria-label="代替テキスト"]') ??
        fail("alt button"),
    );
    await waitFor(() => expect(editor.view.dom.querySelector(".alt-pop")).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(block(editor)).toBe(before);
    expect(editor.view.dom.querySelector(".alt-pop")).not.toBeNull();
  });

  it("defaults to no source and an empty alt text, and to a harmless replace request", () => {
    const editor = mount(SRC);
    const bare = must(editor.schema.nodes.image).create();
    expect(bare.attrs).toEqual({ src: null, alt: "" });
    expect(() => ImageNode.options.requestReplace(1)).not.toThrow();
  });
});
