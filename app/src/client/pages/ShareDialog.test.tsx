// @vitest-environment happy-dom
import {
  findByRole,
  findByText,
  fireEvent,
  getByRole,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import type { Window as HappyWindow } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  fetchMembers,
  inviteMember,
  removeMember,
  setNoteVisibility,
  updateMember,
} from "../api";
import { ShareDialog } from "./ShareDialog";

vi.mock("../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api")>()),
  fetchMembers: vi.fn(),
  inviteMember: vi.fn(),
  removeMember: vi.fn(),
  setNoteVisibility: vi.fn(),
  updateMember: vi.fn(),
}));

const owner = { userId: "u1", name: "葵", email: "a@example.test", role: "owner" } as const;
const guest = { userId: "u2", name: "蓮", email: "b@example.test", role: "viewer" } as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchMembers).mockResolvedValue({ items: [owner, guest] });
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount() {
  const root = document.createElement("div");
  document.body.append(root);
  const onClose = vi.fn();
  const onVisibilityChange = vi.fn();
  render(
    <ShareDialog
      note={{ id: "n1", title: "旅", visibility: "private", role: "owner" }}
      homeHref="/n/n1"
      onClose={onClose}
      onVisibilityChange={onVisibilityChange}
    />,
    root,
  );
  const dialog = await findByRole(root, "dialog", { name: "「旅」を共有" });
  return { dialog, onClose, onVisibilityChange };
}

async function mountWithPendingMemberRead() {
  let resolveRead!: (value: Awaited<ReturnType<typeof fetchMembers>>) => void;
  const pendingRead = new Promise<Awaited<ReturnType<typeof fetchMembers>>>((resolve) => {
    resolveRead = resolve;
  });
  vi.mocked(fetchMembers)
    .mockResolvedValueOnce({ items: [owner, guest] })
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockReturnValueOnce(pendingRead);
  vi.mocked(inviteMember).mockResolvedValue(undefined);
  const { dialog } = await mount();
  await findByRole(dialog, "combobox", { name: "蓮の権限" });
  const form = getByRole(dialog, "form", { name: "メンバーの招待" });
  fireEvent.input(getByRole(form, "textbox", { name: "メールアドレス" }), {
    target: { value: "new@example.test" },
  });
  fireEvent(form, new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }));
  fireEvent.click(await findByRole(dialog, "button", { name: "再読み込み" }));
  await waitFor(() => expect(fetchMembers).toHaveBeenNthCalledWith(3, "n1"));

  async function finishPendingRead() {
    resolveRead({ items: [owner, guest] });
    await pendingRead;
    await (window as unknown as HappyWindow).happyDOM.waitUntilComplete();
  }

  return { dialog, finishPendingRead };
}

/** Sharing controls and visibility changes. / 共有操作と公開範囲の変更。 */
describe("ShareDialog", () => {
  it("moves the decorative check badge to the selected visibility card", async () => {
    const { dialog } = await mount();
    const privateOption = getByRole<HTMLInputElement>(dialog, "radio", {
      name: "非公開",
      checked: true,
    });
    const publicOption = getByRole<HTMLInputElement>(dialog, "radio", {
      name: "公開",
      checked: false,
    });
    const initialBadge = privateOption.labels?.[0]?.querySelector(".share-visibility-check");
    expect(initialBadge?.getAttribute("aria-hidden")).toBe("true");
    expect(dialog.querySelectorAll(".share-visibility-check")).toHaveLength(1);

    publicOption.click();

    await waitFor(() => {
      expect(publicOption.checked).toBe(true);
      expect(privateOption.checked).toBe(false);
      const newBadge = publicOption.labels?.[0]?.querySelector(".share-visibility-check");
      expect(newBadge?.getAttribute("aria-hidden")).toBe("true");
      expect(dialog.querySelectorAll(".share-visibility-check")).toHaveLength(1);
    });
  });

  it("updates reach with the visibility and restores it if saving fails", async () => {
    let reject!: (reason: unknown) => void;
    vi.mocked(setNoteVisibility).mockImplementation(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const { dialog, onVisibilityChange } = await mount();
    expect(queryByRole(dialog, "textbox", { name: "共有リンク" })).toBeNull();
    const publicOption = getByRole<HTMLInputElement>(dialog, "radio", { name: "公開" });
    publicOption.click();
    await waitFor(() => expect(publicOption.checked).toBe(true));
    expect(setNoteVisibility).toHaveBeenCalledWith("n1", "public");
    expect(await findByRole(dialog, "textbox", { name: "共有リンク" })).toBeTruthy();
    reject(new Error("offline"));
    await findByText(dialog, "公開範囲を保存できませんでした。");
    expect(getByRole<HTMLInputElement>(dialog, "radio", { name: "非公開" }).checked).toBe(true);
    expect(queryByRole(dialog, "textbox", { name: "共有リンク" })).toBeNull();
    expect(onVisibilityChange).not.toHaveBeenCalled();
  });

  it("copies the read-only URL and closes with 完了", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { dialog, onClose, onVisibilityChange } = await mount();
    getByRole<HTMLInputElement>(dialog, "radio", { name: "限定公開" }).click();
    const link = await findByRole<HTMLInputElement>(dialog, "textbox", { name: "共有リンク" });
    expect(link.readOnly).toBe(true);
    expect(link.value).toBe(new URL("/n/n1", location.origin).href);
    fireEvent.click(getByRole(dialog, "button", { name: "リンクをコピー" }));
    await findByRole(dialog, "button", { name: "コピーしました" });
    expect(writeText).toHaveBeenCalledWith(link.value);
    expect(onVisibilityChange).toHaveBeenCalledWith("unlisted");
    fireEvent.click(getByRole(dialog, "button", { name: "完了" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("selects the URL for manual copying when clipboard access is denied", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("permission denied")) },
    });
    const { dialog } = await mount();
    getByRole<HTMLInputElement>(dialog, "radio", { name: "限定公開" }).click();
    const link = await findByRole<HTMLInputElement>(dialog, "textbox", { name: "共有リンク" });
    fireEvent.click(getByRole(dialog, "button", { name: "リンクをコピー" }));
    await waitFor(() => {
      expect(document.activeElement).toBe(link);
      expect(link.selectionStart).toBe(0);
      expect(link.selectionEnd).toBe(link.value.length);
    });
  });

  it("keeps the invited member if a read started before the invitation resolves last", async () => {
    let finishInitialRead!: (value: { items: [typeof owner] }) => void;
    const initialRead = new Promise<{ items: [typeof owner] }>((resolve) => {
      finishInitialRead = resolve;
    });
    vi.mocked(fetchMembers).mockReturnValueOnce(initialRead);
    const { dialog } = await mount();
    const form = getByRole(dialog, "form", { name: "メンバーの招待" });
    fireEvent.input(getByRole(form, "textbox", { name: "メールアドレス" }), {
      target: { value: guest.email },
    });
    fireEvent(form, new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }));
    await findByText(dialog, guest.email);
    expect(inviteMember).toHaveBeenCalledWith("n1", guest.email, "viewer");

    finishInitialRead({ items: [owner] });
    await initialRead;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(getByRole(dialog, "combobox", { name: "蓮の権限" })).toBeTruthy();
  });

  it("keeps the new role if a member read started before the role change resolves last", async () => {
    vi.mocked(updateMember).mockResolvedValue(undefined);
    const { dialog, finishPendingRead } = await mountWithPendingMemberRead();
    const role = () => getByRole<HTMLSelectElement>(dialog, "combobox", { name: "蓮の権限" });
    expect(role().value).toBe("viewer");

    fireEvent.input(role(), { target: { value: "editor" } });
    await waitFor(() => {
      expect(updateMember).toHaveBeenCalledWith("n1", guest.userId, "editor");
      expect(role().disabled).toBe(false);
      expect(role().value).toBe("editor");
    });
    await finishPendingRead();

    expect(role().value).toBe("editor");
  });

  it("keeps a member removed if a member read started before the removal resolves last", async () => {
    vi.mocked(removeMember).mockResolvedValue(undefined);
    const { dialog, finishPendingRead } = await mountWithPendingMemberRead();
    const role = () => queryByRole(dialog, "combobox", { name: "蓮の権限" });

    fireEvent.click(getByRole(dialog, "button", { name: "外す" }));
    await findByRole(dialog, "button", { name: "やめる" });
    fireEvent.click(getByRole(dialog, "button", { name: "外す" }));
    await waitFor(() => {
      expect(removeMember).toHaveBeenCalledWith("n1", guest.userId);
      expect(role()).toBeNull();
    });
    await finishPendingRead();

    expect(role()).toBeNull();
  });

  it("reports an unknown email and updates or removes existing members", async () => {
    vi.mocked(inviteMember).mockRejectedValue(new ApiError(404, "/members"));
    const { dialog } = await mount();
    await findByText(dialog, "オーナー");
    const form = getByRole(dialog, "form", { name: "メンバーの招待" });
    fireEvent.input(getByRole(form, "textbox", { name: "メールアドレス" }), {
      target: { value: "x@example.test" },
    });
    fireEvent(form, new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }));
    expect(await findByText(dialog, "このアドレスの Zedi アカウントが見つかりません")).toBeTruthy();
    const role = getByRole<HTMLSelectElement>(dialog, "combobox", { name: "蓮の権限" });
    fireEvent.input(role, { target: { value: "editor" } });
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith("n1", "u2", "editor"));
    await waitFor(() => {
      expect(role.disabled).toBe(false);
      expect(role.value).toBe("editor");
    });
    fireEvent.click(await findByRole(dialog, "button", { name: "外す" }));
    fireEvent.click(await findByRole(dialog, "button", { name: "やめる" }));
    await waitFor(() => expect(queryByRole(dialog, "button", { name: "やめる" })).toBeNull());
    expect(removeMember).not.toHaveBeenCalled();
    fireEvent.click(await findByRole(dialog, "button", { name: "外す" }));
    await findByRole(dialog, "button", { name: "やめる" });
    fireEvent.click(await findByRole(dialog, "button", { name: "外す" }));
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith("n1", "u2"));
    await waitFor(() => expect(queryByRole(dialog, "combobox", { name: "蓮の権限" })).toBeNull());
  });
});
