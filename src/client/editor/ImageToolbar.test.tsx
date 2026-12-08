// @vitest-environment happy-dom
import { fireEvent, getByRole, queryByRole } from "@testing-library/dom";
import { flushSync, render, useState } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageToolbar } from "./ImageToolbar";

afterEach(() => document.body.replaceChildren());

function mount(alt = "元の説明") {
  const root = document.createElement("div");
  document.body.append(root);
  const handlers = { onSaveAlt: vi.fn(), onReplace: vi.fn(), onDelete: vi.fn() };
  render(<ImageToolbar alt={alt} {...handlers} />, root);
  return { root, ...handlers };
}

const altField = (root: HTMLElement) =>
  getByRole(root, "textbox", { name: "代替テキスト" }) as HTMLInputElement;

describe("ImageToolbar", () => {
  it("offers alt text, replace and delete, each with an accessible name", () => {
    const { root } = mount();
    const toolbar = getByRole(root, "toolbar", { name: "画像" });
    for (const name of ["代替テキスト", "置き換え", "削除"]) {
      expect(getByRole(toolbar, "button", { name })).toBeTruthy();
    }
  });

  it("runs replace and delete", () => {
    const { root, onReplace, onDelete } = mount();
    fireEvent.click(getByRole(root, "button", { name: "置き換え" }));
    fireEvent.click(getByRole(root, "button", { name: "削除" }));
    expect(onReplace).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("opens a small editor for the alt text, prefilled, and keeps it closed until asked", () => {
    const { root } = mount("嵐山の渡月橋");
    expect(queryByRole(root, "textbox")).toBeNull();
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    expect(altField(root).value).toBe("嵐山の渡月橋");
  });

  it("saves the typed alt text on Enter and closes the editor", () => {
    const { root, onSaveAlt } = mount();
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    const field = altField(root);
    field.value = "  新しい説明  ";
    flushSync(() => fireEvent.input(field));
    flushSync(() => fireEvent.keyDown(field, { key: "Enter" }));
    expect(onSaveAlt).toHaveBeenCalledExactlyOnceWith("新しい説明");
    expect(queryByRole(root, "textbox")).toBeNull();
  });

  it("saves on blur too, and does not save an unchanged value", () => {
    const { root, onSaveAlt } = mount("同じ");
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    flushSync(() => fireEvent.blur(altField(root)));
    expect(onSaveAlt).not.toHaveBeenCalled();
    const field = altField(root);
    field.value = "変えた";
    flushSync(() => fireEvent.input(field));
    flushSync(() => fireEvent.blur(field));
    expect(onSaveAlt).toHaveBeenCalledExactlyOnceWith("変えた");
  });

  it("ignores Enter that confirms an IME conversion, then saves on a plain Enter", () => {
    const { root, onSaveAlt } = mount();
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    const field = altField(root);
    field.value = "変換中";
    flushSync(() => fireEvent.input(field));
    flushSync(() => fireEvent.keyDown(field, { key: "Enter", isComposing: true }));
    expect(onSaveAlt).not.toHaveBeenCalled();
    expect(altField(root)).toBeTruthy();
    flushSync(() => fireEvent.keyDown(field, { key: "Enter" }));
    expect(onSaveAlt).toHaveBeenCalledExactlyOnceWith("変換中");
  });

  it("leaves a collaborator's newer alt text alone when the field was not edited", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const onSaveAlt = vi.fn();
    let remote: (alt: string) => void = () => {};
    function Harness() {
      const [alt, setAlt] = useState("古い");
      remote = setAlt;
      return (
        <ImageToolbar alt={alt} onSaveAlt={onSaveAlt} onReplace={vi.fn()} onDelete={vi.fn()} />
      );
    }
    render(<Harness />, root);
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    flushSync(() => remote("共同編集の新しい値"));
    flushSync(() => fireEvent.blur(altField(root)));
    flushSync(() => fireEvent.keyDown(altField(root), { key: "Enter" }));
    expect(onSaveAlt).not.toHaveBeenCalled();
  });

  it("saves again when the text goes back to the value it had when opened, after a blur saved a change", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const onSaveAlt = vi.fn();
    function Harness() {
      const [alt, setAlt] = useState("A");
      return (
        <ImageToolbar
          alt={alt}
          onSaveAlt={(next) => {
            onSaveAlt(next);
            setAlt(next);
          }}
          onReplace={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    }
    render(<Harness />, root);
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    const field = altField(root);
    field.value = "B";
    flushSync(() => fireEvent.input(field));
    flushSync(() => fireEvent.blur(field));
    expect(onSaveAlt).toHaveBeenLastCalledWith("B");
    const back = altField(root);
    back.value = "A";
    flushSync(() => fireEvent.input(back));
    flushSync(() => fireEvent.keyDown(back, { key: "Enter" }));
    expect(onSaveAlt).toHaveBeenLastCalledWith("A");
  });

  it("can clear the alt text", () => {
    const { root, onSaveAlt } = mount("消す");
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    const field = altField(root);
    field.value = "";
    flushSync(() => fireEvent.input(field));
    flushSync(() => fireEvent.keyDown(field, { key: "Enter" }));
    expect(onSaveAlt).toHaveBeenCalledExactlyOnceWith("");
  });
});

describe("ImageToolbar details", () => {
  const altButton = (root: HTMLElement) => getByRole(root, "button", { name: "代替テキスト" });
  const open = (root: HTMLElement) => flushSync(() => fireEvent.click(altButton(root)));

  it("tells assistive tech whether the alt editor is open", () => {
    const { root } = mount();
    expect(altButton(root).getAttribute("aria-expanded")).toBe("false");
    open(root);
    expect(altButton(root).getAttribute("aria-expanded")).toBe("true");
  });

  it("closes the alt editor when the button is pressed again", () => {
    const { root } = mount();
    open(root);
    open(root);
    expect(queryByRole(root, "textbox")).toBeNull();
  });

  it("starts from the saved alt text each time it is opened, dropping an unsaved draft", () => {
    const { root } = mount("保存済み");
    open(root);
    const field = altField(root);
    field.value = "書きかけ";
    flushSync(() => fireEvent.input(field));
    open(root);
    open(root);
    expect(altField(root).value).toBe("保存済み");
  });

  it("keeps the editor open and saves nothing for keys other than Enter", () => {
    const { root, onSaveAlt } = mount();
    open(root);
    const field = altField(root);
    field.value = "途中";
    flushSync(() => fireEvent.input(field));
    const event = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    flushSync(() => field.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(onSaveAlt).not.toHaveBeenCalled();
    expect(altField(root)).toBeTruthy();
  });

  it("stops Enter from submitting anything else", () => {
    const { root } = mount();
    open(root);
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    flushSync(() => altField(root).dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
  });

  it("explains what the alt text is for, and labels the field", () => {
    const { root } = mount();
    open(root);
    expect(root.textContent).toContain("画像が表示できないときや、読み上げで使われます");
    const field = altField(root);
    expect(field.autocomplete).toBe("off");
    expect(root.querySelector(`label[for="${field.id}"]`)?.textContent).toBe("代替テキスト");
  });

  it("shows an icon on every button, a label on the first two, and marks delete as dangerous", () => {
    const { root } = mount();
    const buttons = Array.from(root.querySelectorAll<HTMLElement>(".image-toolbar button"));
    expect(buttons.map((button) => button.querySelector("svg") !== null)).toEqual([
      true,
      true,
      true,
    ]);
    expect(buttons.map((button) => button.querySelector(".lbl")?.textContent ?? null)).toEqual([
      "代替テキスト",
      "置き換え",
      null,
    ]);
    expect(buttons.map((button) => button.classList.contains("danger"))).toEqual([
      false,
      false,
      true,
    ]);
    expect(root.querySelector(".image-toolbar .sep")).not.toBeNull();
  });
});

describe("ImageToolbar baseline", () => {
  it("moves the baseline when the field returns to the current alt text without saving, so a later collaborator edit is not overwritten", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const onSaveAlt = vi.fn();
    let remote: (alt: string) => void = () => {};
    function Harness() {
      const [alt, setAlt] = useState("A");
      remote = setAlt;
      return (
        <ImageToolbar
          alt={alt}
          onSaveAlt={(next) => {
            onSaveAlt(next);
            setAlt(next);
          }}
          onReplace={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    }
    render(<Harness />, root);
    flushSync(() => fireEvent.click(getByRole(root, "button", { name: "代替テキスト" })));
    const field = altField(root);
    field.value = "B";
    flushSync(() => fireEvent.input(field));
    flushSync(() => fireEvent.blur(field));
    expect(onSaveAlt).toHaveBeenCalledExactlyOnceWith("B");

    flushSync(() => remote("A"));
    const back = altField(root);
    back.value = "A";
    flushSync(() => fireEvent.input(back));
    flushSync(() => fireEvent.blur(back));
    expect(onSaveAlt).toHaveBeenCalledTimes(1);

    flushSync(() => remote("C"));
    flushSync(() => fireEvent.blur(altField(root)));
    expect(onSaveAlt).toHaveBeenCalledTimes(1);
    expect(onSaveAlt).not.toHaveBeenCalledWith("A");
  });
});
