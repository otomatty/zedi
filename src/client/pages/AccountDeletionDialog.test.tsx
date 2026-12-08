// @vitest-environment happy-dom
import { findByRole, fireEvent, getByRole, queryByText, waitFor } from "@testing-library/dom";
import { flushSync, render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountDeletionError, type AccountApi, type DeletionSummary } from "../accountApi";
import type { WebAuthnClient } from "../lib/webauthn";
import type { SecondFactorApi, SecondFactorMethods } from "../secondFactorApi";
import { AccountDeletionDialog } from "./AccountDeletionDialog";

afterEach(() => document.body.replaceChildren());

const SUMMARY: DeletionSummary = {
  email: "sato@example.com",
  owned: { notes: 4, pages: 128 },
  shared: [
    { id: "a", title: "チームの議事録", color: 2, members: 5, link: false },
    { id: "b", title: "公開メモ", color: null, members: 0, link: true },
  ],
  memberOf: 3,
};
const methodsOf = (overrides: Partial<SecondFactorMethods> = {}): SecondFactorMethods => ({
  passkeys: [],
  totp: true,
  recoveryCodesRemaining: 5,
  recentlyVerified: true,
  ...overrides,
});

async function mount({
  summary = SUMMARY,
  methods = methodsOf(),
  deleteAccount = vi.fn(async () => {}),
  verifyTotp = vi.fn(async () => ({})),
}: {
  summary?: DeletionSummary;
  methods?: SecondFactorMethods | (() => Promise<SecondFactorMethods>);
  deleteAccount?: AccountApi["deleteAccount"];
  verifyTotp?: SecondFactorApi["verifyTotp"];
} = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  const api: AccountApi = { deletionSummary: vi.fn(async () => summary), deleteAccount };
  const secondFactor = {
    methods: typeof methods === "function" ? methods : vi.fn(async () => methods),
    verifyTotp,
  } as unknown as SecondFactorApi;
  const webauthn = { supported: () => false } as unknown as WebAuthnClient;
  render(
    <AccountDeletionDialog
      api={api}
      secondFactor={secondFactor}
      webauthn={webauthn}
      onClose={onClose}
      onDeleted={onDeleted}
    />,
    root,
  );
  const dialog = await findByRole(root, "dialog");
  return { dialog, onClose, onDeleted, api };
}

const button = (dialog: HTMLElement, name: string) =>
  getByRole(dialog, "button", { name }) as HTMLButtonElement;

function submitCode(dialog: HTMLElement) {
  // hono の form は、信頼できない submit に detail を要る。
  button(dialog, "確認する").form?.dispatchEvent(
    new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }),
  );
}

async function typeEmail(dialog: HTMLElement, value: string) {
  const input = (await findByRole(dialog, "textbox")) as HTMLInputElement;
  input.value = value;
  flushSync(() => fireEvent.input(input));
}

describe("AccountDeletionDialog: the summary", () => {
  it("lists what is deleted, the shared notes with members and link, and the notes only joined", async () => {
    const { dialog } = await mount();
    await findByRole(dialog, "list", { name: "共有中のノート" });
    const text = dialog.textContent ?? "";
    expect(text).toContain("あなたが持ち主のノート 4 件(128 ページ)");
    expect(text).toContain("そのうち共有中のノート 2 件");
    expect(text).toContain("チームの議事録");
    expect(text).toContain("メンバー 5 人");
    expect(text).toContain("公開メモ");
    expect(text).toContain("リンクで公開");
    expect(text).toContain("ほかの人のノート 3 件");
    expect(text).toContain("sato@example.com");
  });

  it("leaves out the rows that have nothing in them", async () => {
    const { dialog } = await mount({
      summary: { ...SUMMARY, shared: [], memberOf: 0 },
    });
    await findByRole(dialog, "textbox");
    expect(queryByText(dialog, /共有中のノート/)).toBeNull();
    expect(dialog.textContent).not.toContain("ほかの人のノート");
  });

  it("shows a loading state and a failure with a retry", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const deletionSummary = vi
      .fn<AccountApi["deletionSummary"]>()
      .mockRejectedValueOnce(new Error("x"))
      .mockResolvedValue(SUMMARY);
    render(
      <AccountDeletionDialog
        api={{ deletionSummary, deleteAccount: vi.fn() }}
        secondFactor={{ methods: async () => methodsOf() } as unknown as SecondFactorApi}
        onClose={vi.fn()}
        onDeleted={vi.fn()}
      />,
      root,
    );
    const dialog = await findByRole(root, "dialog");
    expect(dialog.textContent).toContain("読み込み中");
    expect((await findByRole(dialog, "alert")).textContent).toContain("読み込めませんでした");
    fireEvent.click(button(dialog, "再読み込み"));
    await typeEmail(dialog, "");
    expect(deletionSummary).toHaveBeenCalledTimes(2);
  });
});

describe("AccountDeletionDialog: confirming", () => {
  it("enables the button only while the typed address matches", async () => {
    const { dialog, api } = await mount();
    await typeEmail(dialog, "");
    const submit = button(dialog, "アカウントを削除する");
    expect(submit.disabled).toBe(true);
    for (const wrong of ["sato@", "other@example.com", "sato@example.comx"]) {
      await typeEmail(dialog, wrong);
      expect(submit.disabled, wrong).toBe(true);
    }
    fireEvent.click(submit);
    expect(api.deleteAccount).not.toHaveBeenCalled();
    await typeEmail(dialog, "sato@example.com");
    expect(submit.disabled).toBe(false);
  });

  it("deletes with the typed address and reports it", async () => {
    const { dialog, api, onDeleted } = await mount();
    await typeEmail(dialog, " SATO@example.com ");
    fireEvent.click(button(dialog, "アカウントを削除する"));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(api.deleteAccount).toHaveBeenCalledWith(" SATO@example.com ");
  });

  it("disables cancel and close, and says it is deleting, while it runs", async () => {
    let finish: () => void = () => {};
    const { dialog, onClose } = await mount({
      deleteAccount: () => new Promise<void>((resolve) => (finish = resolve)),
    });
    await typeEmail(dialog, "sato@example.com");
    fireEvent.click(button(dialog, "アカウントを削除する"));
    await waitFor(() => expect(button(dialog, "削除しています…").disabled).toBe(true));
    expect(button(dialog, "キャンセル").disabled).toBe(true);
    fireEvent.click(button(dialog, "閉じる"));
    expect(onClose).not.toHaveBeenCalled();
    finish();
  });

  it("shows a failure, stays open and lets the user try again", async () => {
    const deleteAccount = vi
      .fn<AccountApi["deleteAccount"]>()
      .mockRejectedValueOnce(new AccountDeletionError("unexpected"))
      .mockResolvedValue(undefined);
    const { dialog, onClose, onDeleted } = await mount({ deleteAccount });
    await typeEmail(dialog, "sato@example.com");
    fireEvent.click(button(dialog, "アカウントを削除する"));
    expect((await findByRole(dialog, "alert")).textContent).toContain(
      "アカウントを削除できませんでした。時間をおいて再度お試しください。",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    await waitFor(() => expect(button(dialog, "アカウントを削除する").disabled).toBe(false));
    fireEvent.click(button(dialog, "アカウントを削除する"));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
  });
});

describe("AccountDeletionDialog: re-verifying", () => {
  it("asks first when the second step is older than five minutes, then returns to the confirmation", async () => {
    const verifyTotp = vi.fn(async () => ({}));
    const { dialog } = await mount({
      methods: methodsOf({ recentlyVerified: false }),
      verifyTotp,
    });
    expect((await findByRole(dialog, "heading", { name: "まず本人の確認をします" })).tagName).toBe(
      "H2",
    );
    const code = (await findByRole(dialog, "textbox")) as HTMLInputElement;
    code.value = "123456";
    flushSync(() => fireEvent.input(code));
    submitCode(dialog);
    await waitFor(() => expect(verifyTotp).toHaveBeenCalledWith("123456"));
    await findByRole(dialog, "heading", { name: "アカウントを削除しますか？" });
    expect(dialog.textContent).toContain("sato@example.com");
  });

  it("switches to the re-verification when the server refuses with reverification_required", async () => {
    const deleteAccount = vi
      .fn<AccountApi["deleteAccount"]>()
      .mockRejectedValueOnce(new AccountDeletionError("reverification_required"));
    const { dialog } = await mount({ deleteAccount });
    await typeEmail(dialog, "sato@example.com");
    fireEvent.click(button(dialog, "アカウントを削除する"));
    await findByRole(dialog, "heading", { name: "まず本人の確認をします" });
  });

  it("shows a wrong code as an error and stays on the re-verification", async () => {
    const { SecondFactorError } = await import("../secondFactorApi");
    const { dialog } = await mount({
      methods: methodsOf({ recentlyVerified: false }),
      verifyTotp: vi.fn(async () => {
        throw new SecondFactorError("invalid_code");
      }),
    });
    const code = (await findByRole(dialog, "textbox")) as HTMLInputElement;
    code.value = "000000";
    flushSync(() => fireEvent.input(code));
    submitCode(dialog);
    expect((await findByRole(dialog, "alert")).textContent).toContain("コードが正しくありません");
    expect(dialog.textContent).toContain("まず本人の確認をします");
  });
});
