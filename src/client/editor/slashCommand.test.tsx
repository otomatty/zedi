// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { fireEvent, waitFor } from "@testing-library/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, insertImages } from "./createEditor";
import type { ImageHost } from "./imageUpload";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

function host(): ImageHost {
  return {
    noteId: () => "n1",
    isOnline: () => true,
    notify: vi.fn(),
    upload: vi.fn(),
    openInsertDialog: vi.fn(),
  };
}

function mount(images?: ImageHost): Editor {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({ element, searchTargets: async () => [], images });
  editors.push(editor);
  editor.commands.setContent("<p></p>");
  editor.commands.focus();
  return editor;
}

const popup = () => document.querySelector(".suggestion-popup");
const options = () => Array.from(document.querySelectorAll<HTMLElement>(".suggestion-popup li"));
const typeSlash = async (editor: Editor, text: string) => {
  editor.commands.insertContent(text);
  await waitFor(() => expect(options().length).toBeGreaterThan(0));
};
const pick = (title: string) => {
  const option = options().find((li) => li.textContent?.includes(title));
  if (!option) throw new Error(`no option ${title}`);
  fireEvent.mouseDown(option);
};

describe("slash commands", () => {
  it("lists every command after a slash, the image one with its icon and hint", async () => {
    const editor = mount(host());
    await typeSlash(editor, "/");
    expect(options().map((li) => li.querySelector("small")?.textContent ?? null)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      "ファイル・URL",
    ]);
    const image = options().at(-1);
    expect(image?.textContent).toContain("画像");
    expect(image?.querySelector("svg")).not.toBeNull();
  });

  it("narrows the list by what is typed, and says so when nothing matches", async () => {
    const editor = mount(host());
    await typeSlash(editor, "/img");
    expect(options().map((li) => li.textContent)).toEqual(["画像ファイル・URL"]);
    editor.commands.insertContent("zzz");
    await waitFor(() => expect(popup()?.textContent).toBe("コマンドがありません"));
  });

  it("turns the line into the chosen block and removes the typed command", async () => {
    const editor = mount(host());
    await typeSlash(editor, "/h1");
    pick("見出し 1");
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "heading",
      attrs: { level: 1 },
    });
    expect(editor.getText().trim()).toBe("");
  });

  it("keeps the Japanese text before a slash command", async () => {
    const editor = mount();
    await typeSlash(editor, "これは/h1");
    pick("見出し 1");
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "heading",
      attrs: { level: 1 },
      content: [{ type: "text", text: "これは" }],
    });
  });

  it("opens the image dialog for a new image and removes the typed command", async () => {
    const images = host();
    const editor = mount(images);
    await typeSlash(editor, "/img");
    pick("画像");
    expect(images.openInsertDialog).toHaveBeenCalledExactlyOnceWith();
    expect(editor.getText()).toBe("");
    expect(editor.getJSON().content?.[0]).toMatchObject({ type: "paragraph" });
  });

  it("chooses the image with the keyboard too", async () => {
    const images = host();
    const editor = mount(images);
    await typeSlash(editor, "/img");
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    await waitFor(() => expect(images.openInsertDialog).toHaveBeenCalledTimes(1));
  });

  it("does nothing more than clear the command when there is no image host", async () => {
    const editor = mount();
    await typeSlash(editor, "/img");
    expect(() => pick("画像")).not.toThrow();
    expect(editor.getText()).toBe("");
  });
});

describe("without an image host", () => {
  it("takes no part in dropped or pasted images", () => {
    const editor = mount();
    const file = new File([new Uint8Array(3)], "a.png", { type: "image/png" });
    const handled = editor.view.someProp("handlePaste", (handler) =>
      (handler as (...a: unknown[]) => boolean)(
        editor.view,
        Object.assign(new Event("paste", { cancelable: true }), {
          clipboardData: { files: [file], types: ["Files"], items: [], getData: () => "" },
        }),
        null,
      ),
    );
    expect(handled).toBeFalsy();
  });

  it("ignores requests to replace or insert an image", () => {
    const editor = mount();
    const image = editor.extensionManager.extensions.find(
      (extension) => extension.name === "image",
    );
    if (!image) throw new Error("no image extension");
    const { requestReplace } = image.options as { requestReplace: (pos: number) => void };
    expect(() => requestReplace(1)).not.toThrow();
    expect(() => insertImages(editor, [])).not.toThrow();
  });
});
