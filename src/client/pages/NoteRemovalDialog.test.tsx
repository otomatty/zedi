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
import type { NoteVisibility } from "../../shared/types";
import { NoteRemovalDialog } from "./NoteRemovalDialog";

afterEach(() => document.body.replaceChildren());

async function mount(
  kind: "delete" | "leave",
  onConfirm = vi.fn().mockResolvedValue(undefined),
  visibility: NoteVisibility = "private",
) {
  const root = document.createElement("div");
  document.body.append(root);
  const onClose = vi.fn();
  render(
    <NoteRemovalDialog
      kind={kind}
      note={{ title: "研究ノート", pageCount: 12, visibility }}
      onClose={onClose}
      onConfirm={onConfirm}
    />,
    root,
  );
  const dialog = await findByRole(root, "dialog");
  return { dialog, onClose, onConfirm };
}

describe("NoteRemovalDialog (delete)", () => {
  it("names the note, the page count and that it cannot be undone", async () => {
    const { dialog } = await mount("delete");
    expect(getByText(dialog, "「研究ノート」を削除しますか？")).toBeTruthy();
    expect(getByText(dialog, "ノートの中の 12 ページも一緒に削除されます")).toBeTruthy();
    expect(dialog.textContent).toContain(
      "この操作は取り消せません。メンバーもこのノートを開けなくなります。",
    );
  });

  it("enables 削除する only when the exact name is typed", async () => {
    const { dialog, onConfirm } = await mount("delete");
    const button = getByRole(dialog, "button", { name: "削除する" }) as HTMLButtonElement;
    const input = getByRole(dialog, "textbox", {
      name: "確認のため、ノート名を入力してください",
    }) as HTMLInputElement;
    expect(button.disabled).toBe(true);
    for (const wrong of ["研究", "研究ノート ", "研究ノートx", "研究ノ-ト"]) {
      input.value = wrong;
      flushSync(() => fireEvent.input(input));
      expect(button.disabled, wrong).toBe(true);
    }
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
    input.value = "研究ノート";
    flushSync(() => fireEvent.input(input));
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("shows a failure and stays open", async () => {
    const { dialog, onClose } = await mount("delete", vi.fn().mockRejectedValue(new Error("x")));
    const input = getByRole(dialog, "textbox") as HTMLInputElement;
    input.value = "研究ノート";
    flushSync(() => fireEvent.input(input));
    fireEvent.click(getByRole(dialog, "button", { name: "削除する" }));
    expect((await findByRole(dialog, "alert")).textContent).toContain(
      "ノートを削除できませんでした",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes with キャンセル without deleting", async () => {
    const { dialog, onClose, onConfirm } = await mount("delete");
    fireEvent.click(getByRole(dialog, "button", { name: "キャンセル" }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("NoteRemovalDialog (leave)", () => {
  it("asks once, without a name to type", async () => {
    const { dialog, onConfirm } = await mount("leave");
    expect(getByText(dialog, "「研究ノート」から抜けますか？")).toBeTruthy();
    expect(dialog.querySelector("input")).toBeNull();
    fireEvent.click(getByRole(dialog, "button", { name: "抜ける" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("says the note can no longer be opened when it is private", async () => {
    const { dialog } = await mount("leave");
    expect(dialog.textContent).toContain("抜けると、このノートを開けなくなります");
  });

  it.each<NoteVisibility>(["public", "unlisted"])(
    "says the note stays readable when it is %s",
    async (visibility) => {
      const { dialog } = await mount("leave", undefined, visibility);
      expect(dialog.textContent).toContain("抜けてもこのノートは閲覧できます");
      expect(dialog.textContent).not.toContain("開けなくなります");
    },
  );

  it("shows a failure with the leave wording", async () => {
    const { dialog } = await mount("leave", vi.fn().mockRejectedValue(new Error("x")));
    fireEvent.click(getByRole(dialog, "button", { name: "抜ける" }));
    expect((await findByRole(dialog, "alert")).textContent).toContain(
      "ノートから抜けられませんでした",
    );
  });
});

const submit = (dialog: HTMLElement) =>
  fireEvent(
    dialog.querySelector("form") as HTMLFormElement,
    new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }),
  );

describe("NoteRemovalDialog details", () => {
  it("starts with an empty name field and no error", async () => {
    const { dialog } = await mount("delete");
    expect((getByRole(dialog, "textbox") as HTMLInputElement).value).toBe("");
    expect(queryByRole(dialog, "alert")).toBeNull();
  });

  it("does not delete by submitting the form before the name matches, and prevents the browser submit", async () => {
    const { dialog, onConfirm } = await mount("delete");
    expect(submit(dialog)).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("sends once while working, locks the buttons and the close button, then unlocks", async () => {
    let finish: () => void = () => {};
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { dialog, onClose } = await mount("leave", onConfirm);
    const leave = getByRole(dialog, "button", { name: "抜ける" }) as HTMLButtonElement;
    fireEvent.click(leave);
    submit(dialog);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(leave.disabled).toBe(true));
    expect(
      (getByRole(dialog, "button", { name: "キャンセル" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(getByRole(dialog, "button", { name: "閉じる" }));
    expect(onClose).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(leave.disabled).toBe(false));
    fireEvent.click(getByRole(dialog, "button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("clears the error when trying again", async () => {
    let finish: () => void = () => {};
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(new Error("x"))
      .mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const { dialog } = await mount("leave", onConfirm);
    fireEvent.click(getByRole(dialog, "button", { name: "抜ける" }));
    await findByRole(dialog, "alert");
    fireEvent.click(getByRole(dialog, "button", { name: "抜ける" }));
    await waitFor(() => expect(queryByRole(dialog, "alert")).toBeNull());
    finish();
  });

  it("tells what leaving means", async () => {
    const { dialog } = await mount("leave");
    expect(dialog.textContent).toContain("再び参加するには、オーナーからの招待が必要です");
  });
});
