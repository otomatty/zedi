// @vitest-environment happy-dom
import {
  fireEvent,
  getByLabelText,
  getByRole,
  getByText,
  queryByRole,
  within,
} from "@testing-library/dom";
import { flushSync, render, useState } from "hono/jsx/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageInsertDialog } from "./ImageInsertDialog";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:chosen");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => document.body.replaceChildren());

function mount(mode: "insert" | "replace" = "insert") {
  const root = document.createElement("div");
  document.body.append(root);
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(<ImageInsertDialog mode={mode} onSubmit={onSubmit} onClose={onClose} />, root);
  const dialog = getByRole(root, "dialog", { hidden: true }) as HTMLElement;
  return { root, dialog, onSubmit, onClose };
}

const file = (name: string, type: string, size: number) =>
  new File([new Uint8Array(size)], name, { type });
const submitButton = (dialog: HTMLElement, name = "挿入") =>
  getByRole(dialog, "button", { name, hidden: true }) as HTMLButtonElement;
const choose = (dialog: HTMLElement, ...files: File[]) => {
  const input = getByLabelText(dialog, "画像ファイル") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: files, configurable: true });
  flushSync(() => fireEvent.input(input));
};
const openUrlTab = (dialog: HTMLElement) =>
  flushSync(() => fireEvent.click(getByRole(dialog, "button", { name: "URL", hidden: true })));
const typeUrl = (dialog: HTMLElement, value: string) => {
  const input = getByLabelText(dialog, "画像の URL") as HTMLInputElement;
  input.value = value;
  flushSync(() => fireEvent.input(input));
};

describe("ImageInsertDialog", () => {
  it("explains that the first image becomes the card thumbnail and starts with nothing to insert", () => {
    const { dialog } = mount();
    expect(getByText(dialog, "画像を挿入")).toBeTruthy();
    expect(getByText(dialog, "最初の画像がページカードのサムネイルになります")).toBeTruthy();
    expect(getByText(dialog, "PNG・JPEG・GIF・WebP、10 MB まで")).toBeTruthy();
    expect(submitButton(dialog).disabled).toBe(true);
  });

  it("accepts only the four image types in the file picker", () => {
    const { dialog } = mount();
    expect((getByLabelText(dialog, "画像ファイル") as HTMLInputElement).accept).toBe(
      "image/png,image/jpeg,image/gif,image/webp",
    );
  });

  it("shows the chosen file with a preview, its format and size, and enables inserting", () => {
    const { dialog } = mount();
    choose(dialog, file("arashiyama.jpg", "image/jpeg", 2.4 * 1024 * 1024));
    expect(getByText(dialog, "arashiyama.jpg")).toBeTruthy();
    expect(getByText(dialog, "JPEG ・ 2.4 MB")).toBeTruthy();
    expect(dialog.querySelector(".image-dialog-chosen img")?.getAttribute("src")).toBe(
      "blob:chosen",
    );
    expect(submitButton(dialog).disabled).toBe(false);
  });

  it("lets the user pick again with the cross, which disables inserting again", () => {
    const { dialog } = mount();
    choose(dialog, file("a.png", "image/png", 10));
    flushSync(() =>
      fireEvent.click(getByRole(dialog, "button", { name: "選び直す", hidden: true })),
    );
    expect(dialog.querySelector(".image-dialog-chosen")).toBeNull();
    expect(submitButton(dialog).disabled).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:chosen");
  });

  it("sends the file and the trimmed alt text", () => {
    const { dialog, onSubmit } = mount();
    const picked = file("a.png", "image/png", 10);
    choose(dialog, picked);
    const alt = getByLabelText(dialog, /代替テキスト/) as HTMLInputElement;
    alt.value = "  渡月橋  ";
    flushSync(() => fireEvent.input(alt));
    fireEvent.click(submitButton(dialog));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ kind: "file", file: picked, alt: "渡月橋" });
  });

  it("names every unusable file with its reason, and cannot insert", () => {
    const { dialog } = mount();
    choose(
      dialog,
      file("IMG_2041.HEIC", "image/heic", 100),
      file("panorama.png", "image/png", Math.round(14.2 * 1024 * 1024)),
    );
    const alert = getByRole(dialog, "alert", { hidden: true });
    expect(alert.textContent).toContain(
      "IMG_2041.HEIC は使えない形式です。PNG・JPEG・GIF・WebP の画像を選んでください",
    );
    expect(alert.textContent).toContain(
      "panorama.png は 14.2 MB あります。10 MB までの画像を選んでください",
    );
    expect(submitButton(dialog).disabled).toBe(true);
  });

  it("takes the usable file and still reports the others", () => {
    const { dialog } = mount();
    choose(dialog, file("a.svg", "image/svg+xml", 10), file("ok.png", "image/png", 10));
    expect(getByText(dialog, "ok.png")).toBeTruthy();
    expect(getByRole(dialog, "alert", { hidden: true }).textContent).toContain("a.svg");
    expect(submitButton(dialog).disabled).toBe(false);
  });

  it("clears the earlier errors when a good file is chosen afterwards", () => {
    const { dialog } = mount();
    choose(dialog, file("a.svg", "image/svg+xml", 10));
    choose(dialog, file("ok.png", "image/png", 10));
    expect(queryByRole(dialog, "alert", { hidden: true })).toBeNull();
  });

  it("takes a dropped file in the drop area", () => {
    const { dialog } = mount();
    const dropped = file("d.gif", "image/gif", 10);
    const zone = within(dialog).getByText("画像をここにドロップ").parentElement as HTMLElement;
    flushSync(() => fireEvent.drop(zone, { dataTransfer: { files: [dropped], types: ["Files"] } }));
    expect(getByText(dialog, "d.gif")).toBeTruthy();
  });

  describe("URL tab", () => {
    it("cannot insert an empty URL and gives the https hint", () => {
      const { dialog } = mount();
      openUrlTab(dialog);
      expect(getByText(dialog, "https で始まる画像の URL だけ使えます")).toBeTruthy();
      expect(submitButton(dialog).disabled).toBe(true);
    });

    it.each([
      "http://images.example.com/a.jpg",
      "javascript:alert(1)",
      "data:image/png;base64,AA",
      "abc",
    ])("refuses %s with a message under the field", (value) => {
      const { dialog } = mount();
      openUrlTab(dialog);
      typeUrl(dialog, value);
      expect(getByRole(dialog, "alert", { hidden: true }).textContent).toBe(
        "https で始まる URL を入力してください",
      );
      expect(getByLabelText(dialog, "画像の URL").getAttribute("aria-invalid")).toBe("true");
      expect(submitButton(dialog).disabled).toBe(true);
      expect(dialog.querySelector(".image-dialog-url-preview")).toBeNull();
    });

    it("previews an https URL and sends it with the alt text", () => {
      const { dialog, onSubmit } = mount();
      openUrlTab(dialog);
      typeUrl(dialog, " https://images.example.com/kyoto/tofukuji.jpg ");
      expect(dialog.querySelector(".image-dialog-url-preview img")?.getAttribute("src")).toBe(
        "https://images.example.com/kyoto/tofukuji.jpg",
      );
      const alt = getByLabelText(dialog, /代替テキスト/) as HTMLInputElement;
      alt.value = "通天橋";
      flushSync(() => fireEvent.input(alt));
      expect(submitButton(dialog).disabled).toBe(false);
      fireEvent.click(submitButton(dialog));
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
        kind: "url",
        url: "https://images.example.com/kyoto/tofukuji.jpg",
        alt: "通天橋",
      });
    });

    it("says when the image cannot be loaded and cannot insert it", () => {
      const { dialog } = mount();
      openUrlTab(dialog);
      typeUrl(dialog, "https://images.example.com/missing.jpg");
      flushSync(() =>
        fireEvent.error(dialog.querySelector(".image-dialog-url-preview img") as Element),
      );
      expect(getByRole(dialog, "alert", { hidden: true }).textContent).toBe(
        "画像を読み込めませんでした。URL を確かめてください",
      );
      expect(submitButton(dialog).disabled).toBe(true);
      typeUrl(dialog, "https://images.example.com/other.jpg");
      expect(submitButton(dialog).disabled).toBe(false);
    });
  });

  it("closes with Cancel", () => {
    const { dialog, onClose } = mount();
    fireEvent.click(getByRole(dialog, "button", { name: "キャンセル", hidden: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is worded for replacing in replace mode and keeps the alt text out of it", () => {
    const { dialog } = mount("replace");
    expect(getByText(dialog, "画像を置き換え")).toBeTruthy();
    choose(dialog, file("a.png", "image/png", 10));
    expect(queryByRole(dialog, "textbox", { hidden: true })).toBeNull();
    expect(submitButton(dialog, "置き換え").disabled).toBe(false);
  });
});

describe("ImageInsertDialog details", () => {
  it("starts without errors, an alt field or a chosen file", () => {
    const { dialog } = mount();
    expect(queryByRole(dialog, "alert", { hidden: true })).toBeNull();
    expect(queryByRole(dialog, "textbox", { hidden: true })).toBeNull();
    expect(dialog.querySelector(".image-dialog-chosen")).toBeNull();
  });

  it("shows the paste and drag hint only while nothing is chosen and nothing failed", () => {
    const { dialog } = mount();
    const hint = /ドラッグ＆ドロップや、コピーした画像の貼り付け/;
    expect(within(dialog).queryByText(hint)).not.toBeNull();
    choose(dialog, file("a.svg", "image/svg+xml", 10));
    expect(within(dialog).queryByText(hint)).toBeNull();
    choose(dialog, file("a.png", "image/png", 10));
    expect(within(dialog).queryByText(hint)).toBeNull();
  });

  it("labels each format by name", () => {
    for (const [type, label] of [
      ["image/png", "PNG"],
      ["image/gif", "GIF"],
      ["image/webp", "WebP"],
    ] as const) {
      const { dialog } = mount();
      choose(dialog, file(`a.${label}`, type, 2048));
      expect(getByText(dialog, `${label} ・ 2 KB`)).toBeTruthy();
      document.body.replaceChildren();
    }
  });

  it("starts the alt text empty and without a placeholder in the file tab", () => {
    const { dialog } = mount();
    choose(dialog, file("a.png", "image/png", 10));
    const alt = getByLabelText(dialog, /代替テキスト/) as HTMLInputElement;
    expect(alt.value).toBe("");
    expect(alt.placeholder).toBe("");
  });

  it("offers the alt field in the URL tab only once the URL is valid, with an example", () => {
    const { dialog } = mount();
    openUrlTab(dialog);
    expect(queryByRole(dialog, "textbox", { name: /代替テキスト/, hidden: true })).toBeNull();
    typeUrl(dialog, "http://insecure.example/a.jpg");
    expect(queryByRole(dialog, "textbox", { name: /代替テキスト/, hidden: true })).toBeNull();
    typeUrl(dialog, "https://images.example.com/a.jpg");
    expect((getByLabelText(dialog, /代替テキスト/) as HTMLInputElement).placeholder).toBe(
      "例: 東福寺の通天橋",
    );
  });

  it("marks the URL field invalid only when it is invalid or the image is broken", () => {
    const { dialog } = mount();
    openUrlTab(dialog);
    const field = getByLabelText(dialog, "画像の URL");
    expect(field.getAttribute("aria-invalid")).toBeNull();
    typeUrl(dialog, "https://images.example.com/a.jpg");
    expect(field.getAttribute("aria-invalid")).toBeNull();
    flushSync(() =>
      fireEvent.error(dialog.querySelector(".image-dialog-url-preview img") as Element),
    );
    expect(field.getAttribute("aria-invalid")).toBe("true");
  });

  it("sends what the current tab shows, whatever the other tab holds", () => {
    const { dialog, onSubmit } = mount();
    const picked = file("a.png", "image/png", 10);
    choose(dialog, picked);
    openUrlTab(dialog);
    typeUrl(dialog, "https://images.example.com/a.jpg");
    fireEvent.click(submitButton(dialog));
    expect(onSubmit).toHaveBeenLastCalledWith({
      kind: "url",
      url: "https://images.example.com/a.jpg",
      alt: "",
    });
    flushSync(() =>
      fireEvent.click(getByRole(dialog, "button", { name: "ファイル", hidden: true })),
    );
    fireEvent.click(submitButton(dialog));
    expect(onSubmit).toHaveBeenLastCalledWith({ kind: "file", file: picked, alt: "" });
  });

  it("keeps the chosen file when the user switches tabs and back", () => {
    const { dialog } = mount();
    choose(dialog, file("keep.png", "image/png", 10));
    openUrlTab(dialog);
    flushSync(() =>
      fireEvent.click(getByRole(dialog, "button", { name: "ファイル", hidden: true })),
    );
    expect(getByText(dialog, "keep.png")).toBeTruthy();
  });

  it("gives both tabs an icon and marks the current one as pressed", () => {
    const { dialog } = mount();
    const tabs = ["ファイル", "URL"].map(
      (name) => getByRole(dialog, "button", { name, hidden: true }) as HTMLElement,
    );
    expect(tabs.every((tab) => tab.querySelector("svg") !== null)).toBe(true);
    expect(tabs.map((tab) => tab.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  });

  it("clears the earlier reasons when the user picks again", () => {
    const { dialog } = mount();
    choose(dialog, file("a.svg", "image/svg+xml", 10), file("ok.png", "image/png", 10));
    flushSync(() =>
      fireEvent.click(getByRole(dialog, "button", { name: "選び直す", hidden: true })),
    );
    expect(queryByRole(dialog, "alert", { hidden: true })).toBeNull();
  });

  it("ignores an empty selection without clearing what is chosen", () => {
    const { dialog } = mount();
    choose(dialog, file("a.png", "image/png", 10));
    choose(dialog);
    expect(getByText(dialog, "a.png")).toBeTruthy();
  });
});

describe("ImageInsertDialog file picking", () => {
  it("picks one file at a time, since only one can be inserted from the dialog", () => {
    const { dialog } = mount();
    expect((getByLabelText(dialog, "画像ファイル") as HTMLInputElement).multiple).toBe(false);
  });

  const dropZone = (dialog: HTMLElement) =>
    within(dialog).getByText("画像をここにドロップ").parentElement as HTMLElement;

  it("opens the file picker from the button and keeps the hidden input out of the tab order", () => {
    const { dialog } = mount();
    const input = getByLabelText(dialog, "画像ファイル") as HTMLInputElement;
    const click = vi.spyOn(input, "click");
    fireEvent.click(getByRole(dialog, "button", { name: "ファイルを選ぶ", hidden: true }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(input.tabIndex).toBe(-1);
  });

  it("lets a drag be dropped on the area, and survives a drop without data", () => {
    const { dialog } = mount();
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    dropZone(dialog).dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    dropZone(dialog).dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(dialog.querySelector(".image-dialog-chosen")).toBeNull();
    expect(queryByRole(dialog, "alert", { hidden: true })).toBeNull();
  });

  it("releases the preview when it is closed", async () => {
    let close = () => {};
    const Host = () => {
      const [open, setOpen] = useState(true);
      close = () => setOpen(false);
      return open ? (
        <ImageInsertDialog mode="insert" onSubmit={vi.fn()} onClose={vi.fn()} />
      ) : (
        <p />
      );
    };
    const root = document.createElement("div");
    document.body.append(root);
    render(<Host />, root);
    await new Promise((resolve) => setTimeout(resolve, 0));
    choose(root, file("a.png", "image/png", 10));
    vi.mocked(URL.revokeObjectURL).mockClear();
    flushSync(() => close());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:chosen");
  });

  it("releases the previous preview when another file replaces it", () => {
    const { dialog } = mount();
    choose(dialog, file("a.png", "image/png", 10));
    vi.mocked(URL.revokeObjectURL).mockClear();
    flushSync(() =>
      fireEvent.click(getByRole(dialog, "button", { name: "選び直す", hidden: true })),
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });
});
