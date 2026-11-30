// @vitest-environment happy-dom
import {
  findByRole,
  fireEvent,
  getByRole,
  getByText,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import { render, useState } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "./Dialog";

function attach() {
  const container = document.createElement("div");
  document.body.append(container);
  return container;
}

function Fixture({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        共有する
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        親から閉じる
      </button>
      <button type="button" onClick={() => setMounted(false)}>
        親から取り除く
      </button>
      {mounted && (
        <Dialog
          open={open}
          title="共有"
          onClose={() => {
            setMounted(false);
            onClose?.();
          }}
        >
          内容
        </Dialog>
      )}
    </>
  );
}

afterEach(() => document.body.replaceChildren());

/** Native modal state, labeling, and dismissal. / ネイティブモーダルの状態、名前、閉じ方。 */
describe("Dialog", () => {
  it("opens a named native modal with its description, content, and footer", async () => {
    const container = attach();
    render(
      <Dialog
        open
        title="共有"
        description="リンクを作成"
        onClose={vi.fn()}
        footer={<button>保存</button>}
      >
        <p>公開範囲</p>
      </Dialog>,
      container,
    );

    const dialog = await findByRole<HTMLDialogElement>(container, "dialog", {
      name: "共有",
      description: "リンクを作成",
    });
    expect(dialog.localName).toBe("dialog");
    expect(dialog.open).toBe(true);
    expect(getByText(dialog, "公開範囲").textContent).toBe("公開範囲");
    expect(getByRole(dialog, "button", { name: "保存" }).localName).toBe("button");
  });

  it("closes the native modal when open changes to false", async () => {
    const container = attach();
    const onClose = vi.fn();
    render(<Fixture onClose={onClose} />, container);
    const trigger = getByRole(container, "button", { name: "共有する" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await findByRole<HTMLDialogElement>(container, "dialog", { name: "共有" });
    getByRole(dialog, "button", { name: "閉じる" }).focus();

    fireEvent.click(getByRole(container, "button", { name: "親から閉じる" }));

    await waitFor(() => {
      expect(dialog.open).toBe(false);
      expect(queryByRole(container, "dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    {
      dismissal: "Escape",
      dismiss: (_container: HTMLElement, button: HTMLElement) =>
        fireEvent.keyDown(button, { key: "Escape" }),
    },
    {
      dismissal: "the close button",
      dismiss: (_container: HTMLElement, button: HTMLElement) => fireEvent.click(button),
    },
    {
      dismissal: "unmounting",
      dismiss: (container: HTMLElement) =>
        fireEvent.click(getByRole(container, "button", { name: "親から取り除く" })),
    },
  ])("closes the native modal and restores trigger focus after $dismissal", async ({ dismiss }) => {
    const container = attach();
    render(<Fixture />, container);
    const trigger = getByRole(container, "button", { name: "共有する" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await findByRole<HTMLDialogElement>(container, "dialog", { name: "共有" });
    const closeButton = getByRole(dialog, "button", { name: "閉じる" });
    closeButton.focus();
    expect(document.activeElement).toBe(closeButton);

    dismiss(container, closeButton);

    await waitFor(() => {
      expect(dialog.isConnected).toBe(false);
      expect(dialog.open).toBe(false);
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("closes without focusing an opener removed while the dialog was open", async () => {
    const container = attach();
    const opener = document.createElement("button");
    document.body.append(opener);
    render(<Fixture />, container);
    opener.focus();
    fireEvent.click(getByRole(container, "button", { name: "共有する" }));
    const dialog = await findByRole<HTMLDialogElement>(container, "dialog", { name: "共有" });
    opener.remove();
    const focus = vi.spyOn(opener, "focus");

    fireEvent.click(getByRole(dialog, "button", { name: "閉じる" }));

    await waitFor(() => expect(dialog.open).toBe(false));
    expect(focus).not.toHaveBeenCalled();
  });

  it("keeps the dialog open on content clicks and delegates backdrop dismissal", async () => {
    const container = attach();
    const onClose = vi.fn();
    render(
      <Dialog open title="共有" onClose={onClose}>
        <button>操作</button>
      </Dialog>,
      container,
    );
    const dialog = await findByRole(container, "dialog", { name: "共有" });

    fireEvent.click(getByRole(dialog, "button", { name: "操作" }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(dialog, { clientX: 10, clientY: 10 });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("delegates dismissal through the close button, Escape, and native cancel", async () => {
    const container = attach();
    const onClose = vi.fn();
    render(
      <Dialog open title="共有" onClose={onClose}>
        内容
      </Dialog>,
      container,
    );
    const dialog = await findByRole(container, "dialog", { name: "共有" });

    const closeButton = getByRole(dialog, "button", { name: "閉じる" });
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(closeButton, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
