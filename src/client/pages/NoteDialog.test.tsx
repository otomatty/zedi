// @vitest-environment happy-dom
import {
  findByRole,
  fireEvent,
  getByRole,
  getByText,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import { flushSync, render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoteDialog } from "./NoteDialog";

afterEach(() => document.body.replaceChildren());

async function mount(
  props: Partial<Parameters<typeof NoteDialog>[0]> = {},
  onSubmit = vi.fn().mockResolvedValue(undefined),
) {
  const root = document.createElement("div");
  document.body.append(root);
  const onClose = vi.fn();
  render(<NoteDialog mode="create" onClose={onClose} onSubmit={onSubmit} {...props} />, root);
  const dialog = await findByRole(root, "dialog");
  const input = getByRole(dialog, "textbox", { name: "ノート名" }) as HTMLInputElement;
  const type = (value: string) => {
    input.value = value;
    flushSync(() => fireEvent.input(input));
  };
  return { dialog, input, type, onClose, onSubmit };
}

const createButton = (dialog: HTMLElement) =>
  getByRole(dialog, "button", { name: "作成して開く" }) as HTMLButtonElement;

describe("NoteDialog (create)", () => {
  it("explains that the note is created privately", async () => {
    const { dialog } = await mount();
    expect(getByText(dialog, "新しいノート")).toBeTruthy();
    expect(getByText(dialog, /で作成します。メンバーの招待や公開範囲は/)).toBeTruthy();
  });

  it("cannot create with an empty or whitespace-only name", async () => {
    const { dialog, type, onSubmit } = await mount();
    expect(createButton(dialog).disabled).toBe(true);
    type("   ");
    expect(createButton(dialog).disabled).toBe(true);
    fireEvent.click(createButton(dialog));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("counts characters and blocks names over 80 characters", async () => {
    const { dialog, type } = await mount();
    type("あ".repeat(80));
    expect(getByText(dialog, "80 / 80")).toBeTruthy();
    expect(createButton(dialog).disabled).toBe(false);
    type("あ".repeat(81));
    expect(getByText(dialog, "81 / 80")).toBeTruthy();
    expect(createButton(dialog).disabled).toBe(true);
  });

  it("sends the trimmed name without a color unless one is picked", async () => {
    const { dialog, type, onSubmit } = await mount();
    type("  研究ノート ");
    fireEvent.click(createButton(dialog));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("研究ノート", null));
  });

  it("sends the picked color, and picking it again goes back to automatic", async () => {
    const { dialog, type, onSubmit } = await mount();
    type("A");
    const group = getByRole(dialog, "radiogroup", { name: "色" });
    const orange = getByRole(group, "radio", { name: "オレンジ" });
    flushSync(() => fireEvent.click(orange));
    expect(orange.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(createButton(dialog));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("A", 2));

    flushSync(() => fireEvent.click(getByRole(group, "radio", { name: "オレンジ" })));
    expect(getByRole(group, "radio", { name: "オレンジ" }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("previews the initial and the picked color", async () => {
    const { dialog, type } = await mount();
    type("研究ノート");
    const preview = getByText(dialog, "研", { selector: ".note-swatch" });
    flushSync(() => fireEvent.click(getByRole(dialog, "radio", { name: "紫" })));
    expect(getByText(dialog, "研", { selector: ".note-swatch" }).style.backgroundColor).toBe(
      "var(--person-4)",
    );
    expect(preview.style.backgroundColor).toBe("var(--person-4)");
  });

  it("submits with Enter in the name field", async () => {
    const { input, type, onSubmit } = await mount();
    type("A");
    const form = input.closest("form") as HTMLFormElement;
    fireEvent(form, new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("A", null));
  });

  it("shows a failure inside the dialog and keeps it open for another try", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined);
    const { dialog, type, onClose } = await mount({}, onSubmit);
    type("A");
    fireEvent.click(createButton(dialog));
    expect((await findByRole(dialog, "alert")).textContent).toContain(
      "ノートを作成できませんでした",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(createButton(dialog).disabled).toBe(false);
    fireEvent.click(createButton(dialog));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  });

  it("does not send twice while saving, and closes with キャンセル", async () => {
    let finish: () => void = () => {};
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { dialog, type, onClose } = await mount({}, onSubmit);
    type("A");
    fireEvent.click(createButton(dialog));
    fireEvent.click(createButton(dialog));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(createButton(dialog).disabled).toBe(true));
    finish();
    await waitFor(() => expect(createButton(dialog).disabled).toBe(false));
    fireEvent.click(getByRole(dialog, "button", { name: "キャンセル" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("NoteDialog (edit)", () => {
  it("starts from the current name and color and saves them with 保存", async () => {
    const { dialog, input, type, onSubmit } = await mount({
      mode: "edit",
      initial: { title: "旅", color: 3 },
    });
    expect(getByText(dialog, "ノートの名前と色")).toBeTruthy();
    expect(input.value).toBe("旅");
    expect(getByRole(dialog, "radio", { name: "青" }).getAttribute("aria-checked")).toBe("true");
    expect(dialog.textContent).not.toContain("非公開で作成します");
    type("旅行");
    fireEvent.click(getByRole(dialog, "button", { name: "保存" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("旅行", 3));
  });

  it("reports a save failure with the edit wording", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("x"));
    const { dialog } = await mount(
      { mode: "edit", initial: { title: "旅", color: null } },
      onSubmit,
    );
    fireEvent.click(getByRole(dialog, "button", { name: "保存" }));
    expect((await findByRole(dialog, "alert")).textContent).toContain(
      "ノートを保存できませんでした",
    );
  });
});

describe("NoteDialog details", () => {
  it("marks the name field invalid only above 80 characters", async () => {
    const { input, type } = await mount();
    type("あ".repeat(80));
    expect(input.getAttribute("aria-invalid")).toBeNull();
    type("あ".repeat(81));
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("shows each color in its own swatch and a check only on the chosen one", async () => {
    const { dialog } = await mount({ initial: { title: "A", color: 3 } });
    const radios = ["青緑", "オレンジ", "青", "紫"].map(
      (name) => getByRole(dialog, "radio", { name }) as HTMLElement,
    );
    expect(radios.map((radio) => radio.style.backgroundColor)).toEqual([
      "var(--person-1)",
      "var(--person-2)",
      "var(--person-3)",
      "var(--person-4)",
    ]);
    expect(radios.map((radio) => radio.querySelector("svg") !== null)).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it("previews a placeholder name until one is typed", async () => {
    const { dialog, type } = await mount();
    const preview = () => dialog.querySelector(".note-dialog-preview") as HTMLElement;
    expect(preview().textContent).toContain("ノート名");
    type("旅");
    expect(preview().querySelector("strong")?.textContent).toBe("旅");
  });

  it("previews the automatic color given by the caller, gray by default", async () => {
    const swatch = (dialog: HTMLElement) => dialog.querySelector(".note-swatch") as HTMLElement;
    expect(swatch((await mount()).dialog).style.backgroundColor).toBe("var(--ink-3)");
    document.body.replaceChildren();
    const custom = await mount({ autoColor: "var(--person-2)" });
    expect(swatch(custom.dialog).style.backgroundColor).toBe("var(--person-2)");
  });

  it("clears the error when saving again", async () => {
    let finish: () => void = () => {};
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error("x"))
      .mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const { dialog, type } = await mount({}, onSubmit);
    type("A");
    fireEvent.click(createButton(dialog));
    await findByRole(dialog, "alert");
    fireEvent.click(createButton(dialog));
    await waitFor(() => expect(queryByRole(dialog, "alert")).toBeNull());
    finish();
  });

  it("cannot be closed while saving", async () => {
    let finish: () => void = () => {};
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { dialog, type, onClose } = await mount({}, onSubmit);
    type("A");
    fireEvent.click(createButton(dialog));
    await waitFor(() => expect(createButton(dialog).disabled).toBe(true));
    expect(
      (getByRole(dialog, "button", { name: "キャンセル" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(getByRole(dialog, "button", { name: "閉じる" }));
    expect(onClose).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(createButton(dialog).disabled).toBe(false));
    fireEvent.click(getByRole(dialog, "button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not let the browser submit the form itself", async () => {
    const { input, type } = await mount();
    type("A");
    const form = input.closest("form") as HTMLFormElement;
    const notCancelled = fireEvent(
      form,
      new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }),
    );
    expect(notCancelled).toBe(false);
  });
});
