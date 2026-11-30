// @vitest-environment happy-dom
import {
  findByRole,
  fireEvent,
  getByRole,
  getByText,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import type { Window as HappyWindow } from "happy-dom";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppHeader, Breadcrumb } from "./AppHeader";

/** Header slots, callbacks, and location navigation. / ヘッダーのスロット、操作、現在地ナビゲーション。 */
describe("AppHeader and Breadcrumb", () => {
  const viewport = (window as unknown as HappyWindow).happyDOM;
  const defaultWidth = window.innerWidth;
  afterEach(() => viewport.setViewport({ width: defaultWidth }));

  it("renders header slots and wires search and new-page actions", () => {
    const container = document.createElement("div");
    const onOpenSearch = vi.fn();
    const onNewPage = vi.fn();
    render(
      <AppHeader
        lead={<a href="/">Zedi</a>}
        actions={<button type="button">共有</button>}
        onOpenSearch={onOpenSearch}
        onNewPage={onNewPage}
        menu={{ items: [] }}
        user={{ name: "葵", email: "a@example.test", online: true, onSignOut: vi.fn() }}
      />,
      container,
    );
    const header = getByRole(container, "banner");
    const search = getByRole(header, "button", { name: /ページ・本文・コマンドを探す/ });
    const newPage = getByRole(header, "button", { name: "新しいページ" });

    fireEvent.click(search);
    fireEvent.click(newPage);

    expect(onOpenSearch).toHaveBeenCalledTimes(1);
    expect(onNewPage).toHaveBeenCalledTimes(1);
    expect(getByRole(header, "link", { name: "Zedi" }).getAttribute("href")).toBe("/");
    expect(getByRole(header, "button", { name: "共有" }).textContent).toBe("共有");
    expect(
      getByRole(header, "button", { name: "移動先のメニュー" }).getAttribute("aria-haspopup"),
    ).toBe("dialog");
    expect(getByRole(header, "img", { name: "葵" }).textContent).toBe("葵");
  });

  it("allows a custom new-page label", () => {
    const container = document.createElement("div");
    render(
      <AppHeader
        lead={<span>Zedi</span>}
        onOpenSearch={vi.fn()}
        onNewPage={vi.fn()}
        newPageLabel="下書きを追加"
        menu={{ items: [] }}
        user={{ name: "葵", email: "a@example.test", online: true, onSignOut: vi.fn() }}
      />,
      container,
    );

    expect(getByRole(container, "button", { name: "下書きを追加" }).textContent).toBe(
      "下書きを追加",
    );
    expect(queryByRole(container, "button", { name: "新しいページ" })).toBeNull();
  });

  it.each([
    { width: 640, compactNewPage: false, visibleLabel: "" },
    { width: 641, compactNewPage: false, visibleLabel: "新しいページ" },
    { width: 1280, compactNewPage: true, visibleLabel: "" },
    { width: 1281, compactNewPage: true, visibleLabel: "新しいページ" },
  ])(
    "shows one accessible new-page action at $width px",
    ({ width, compactNewPage, visibleLabel }) => {
      viewport.setViewport({ width });
      const container = document.createElement("div");
      const onNewPage = vi.fn();
      render(
        <AppHeader
          lead={<span>Zedi</span>}
          onOpenSearch={vi.fn()}
          onNewPage={onNewPage}
          compactNewPage={compactNewPage}
          menu={{ items: [] }}
          user={{ name: "葵", email: "a@example.test", online: true, onSignOut: vi.fn() }}
        />,
        container,
      );

      const newPage = getByRole(container, "button", { name: "新しいページ" });
      fireEvent.click(newPage);

      expect(newPage.textContent).toBe(visibleLabel);
      expect(onNewPage).toHaveBeenCalledOnce();
    },
  );

  it("omits new page creation for viewers", () => {
    const container = document.createElement("div");
    render(
      <AppHeader
        lead={<span>Zedi</span>}
        onOpenSearch={vi.fn()}
        menu={{ items: [] }}
        user={{ name: "葵", email: "a@example.test", online: true, onSignOut: vi.fn() }}
      />,
      container,
    );
    expect(queryByRole(container, "button", { name: "新しいページ" })).toBeNull();
    expect(getByRole(container, "button", { name: "アカウント" })).toBeTruthy();
  });

  it("switches to icon-only when the viewport narrows while mounted", async () => {
    viewport.setViewport({ width: 641 });
    const container = document.createElement("div");
    render(
      <AppHeader
        lead={<span>Zedi</span>}
        onOpenSearch={vi.fn()}
        onNewPage={vi.fn()}
        menu={{ items: [] }}
        user={{ name: "葵", email: "a@example.test", online: true, onSignOut: vi.fn() }}
      />,
      container,
    );
    const newPage = () => getByRole(container, "button", { name: "新しいページ" });
    expect(newPage().textContent).toBe("新しいページ");
    await viewport.waitUntilComplete();

    viewport.setViewport({ width: 640 });

    await waitFor(() => expect(newPage().textContent).toBe(""));
  });

  it("links ancestor locations and displays a plain-text current location", () => {
    const container = document.createElement("div");
    render(
      <Breadcrumb
        items={[{ label: "ノート", href: "/notes", color: "#0f7c8c" }, { label: "旅行メモ" }]}
      />,
      container,
    );

    const nav = getByRole(container, "navigation", { name: "現在地" });
    expect(getByRole(nav, "link", { name: "ノート" }).getAttribute("href")).toBe("/notes");
    expect(getByText(nav, "旅行メモ").textContent).toBe("旅行メモ");
    expect(queryByRole(nav, "link", { name: "旅行メモ" })).toBeNull();
    expect(nav.textContent).toBe("ノート / 旅行メモ");
  });

  it("keeps the full page title on the breadcrumb element styled for ellipsis", () => {
    const container = document.createElement("div");
    const title = "長いページタイトルでも省略前の全文を現在地として確認できる旅行の記録";
    render(
      <Breadcrumb
        items={[{ label: "ノート", href: "/notes", color: "#0f7c8c" }, { label: title }]}
      />,
      container,
    );

    const nav = getByRole(container, "navigation", { name: "現在地" });
    const current = getByText(nav, title);
    expect(current.textContent).toBe(title);
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.classList.contains("z-breadcrumb-title")).toBe(true);
  });
});

it("closes the previous menu on opening another and restores focus on Escape", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  try {
    render(
      <AppHeader
        lead={<span>Zedi</span>}
        onOpenSearch={vi.fn()}
        menu={{ items: [] }}
        user={{ name: "葵", email: "a@example.test", online: true, onSignOut: vi.fn() }}
      />,
      container,
    );
    const appTrigger = getByRole(container, "button", { name: "移動先のメニュー" });
    const accountTrigger = getByRole(container, "button", { name: "アカウント" });
    fireEvent.click(appTrigger);
    await findByRole(container, "dialog", { name: "移動先" });
    expect(appTrigger.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(accountTrigger);

    const account = await findByRole(container, "dialog", { name: "アカウント" });
    expect(accountTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(appTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(queryByRole(container, "dialog", { name: "移動先" })).toBeNull();

    const signOut = getByRole(account, "button", { name: "サインアウト" });
    signOut.focus();
    fireEvent.keyDown(signOut, { key: "Escape" });

    await waitFor(() => expect(accountTrigger.getAttribute("aria-expanded")).toBe("false"));
    expect(queryByRole(container, "dialog")).toBeNull();
    expect(document.activeElement).toBe(accountTrigger);
  } finally {
    container.remove();
  }
});
