// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { findByRole, fireEvent, getAllByRole, waitFor } from "@testing-library/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEditor, type LinkTarget } from "./createEditor";

let editor: Editor;
afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});

function mount(
  searchTargets: (query: string) => Promise<LinkTarget[]>,
  createTarget?: (title: string) => LinkTarget,
) {
  const element = document.createElement("div");
  document.body.append(element);
  editor = createEditor({ element, searchTargets, createTarget });
  editor.commands.focus();
  return editor;
}

const existing = { id: "existing", title: "既存のページ" };
const option = (name: string) => findByRole(document.body, "option", { name });
const createLabel = (title: string) => `「${title}」というページを作る`;

function expectLink(target: LinkTarget) {
  expect(editor.getJSON().content).toEqual([
    {
      type: "paragraph",
      content: [
        { type: "text", text: "これは" },
        { type: "wikiLink", attrs: { title: target.title, targetId: target.id } },
        { type: "text", text: " " },
      ],
    },
  ]);
}

describe("WikiLink suggestions", () => {
  it("links an existing page after Japanese text and leaves the prefix intact", async () => {
    const searchTargets = vi.fn(async () => [existing]);
    mount(searchTargets).commands.insertContent("これは[[");
    fireEvent.mouseDown(await option(existing.title));
    expect(searchTargets).toHaveBeenCalledWith("");
    expectLink(existing);
  });

  it.each(["Enter", "click"])("creates a page once when picked by %s", async (method) => {
    const created = { id: "created", title: "戻り値のタイトル" };
    const createTarget = vi.fn(() => created);
    mount(async () => [existing], createTarget).commands.insertContent("これは[[　新しい ページ  ");
    const creation = await option(createLabel("新しい ページ"));
    expect(getAllByRole(document.body, "option").map((item) => item.textContent)).toEqual([
      existing.title,
      createLabel("新しい ページ"),
    ]);
    expect(creation.querySelector("svg")).not.toBeNull();
    expect(createTarget).not.toHaveBeenCalled();

    if (method === "Enter") {
      fireEvent.keyDown(editor.view.dom, { key: "ArrowDown" });
      fireEvent.keyDown(editor.view.dom, { key: "Enter" });
    } else {
      fireEvent.mouseDown(creation);
    }

    expect(createTarget).toHaveBeenCalledExactlyOnceWith("新しい ページ");
    expectLink(created);
  });

  it.each([
    ["", existing.title],
    ["　 ", existing.title],
    ["a".repeat(201), existing.title],
    ["新[ページ", existing.title],
    ["新]ページ", existing.title],
    ["　example ", " Example "],
  ])("omits creation for query %j and existing title %j", async (query, title) => {
    const createTarget = vi.fn();
    mount(async () => [{ ...existing, title }], createTarget).commands.insertContent(`[[${query}`);
    await option(title.trim());
    expect(getAllByRole(document.body, "option")).toHaveLength(1);
    expect(createTarget).not.toHaveBeenCalled();
  });

  it("allows a trimmed title of exactly 200 characters", async () => {
    const title = "題".repeat(200);
    mount(async () => [], vi.fn()).commands.insertContent(`[[　${title} `);
    expect(await option(createLabel(title))).toBeDefined();
  });

  it("omits creation when no create callback is supplied", async () => {
    mount(async () => [existing]).commands.insertContent("[[新しいページ");
    await option(existing.title);
    expect(getAllByRole(document.body, "option")).toHaveLength(1);
  });

  it("keeps creation unavailable after a search failure", async () => {
    const searchTargets = vi.fn().mockRejectedValue(new Error("search unavailable"));
    const createTarget = vi.fn();
    mount(searchTargets, createTarget).commands.insertContent("[[まだないページ");
    await waitFor(() => expect(searchTargets).toHaveBeenCalledWith("まだないページ"));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(document.querySelector(".suggestion-popup")?.textContent).toBe(
      "一致するページがありません",
    );
    expect(createTarget).not.toHaveBeenCalled();
  });
});
