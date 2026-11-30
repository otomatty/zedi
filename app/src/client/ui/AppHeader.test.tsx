// @vitest-environment happy-dom
import { fireEvent, getByRole, getByText, queryByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { AppHeader, Breadcrumb } from "./AppHeader";

/** Header slots, callbacks, and location navigation. / ヘッダーのスロット、操作、現在地ナビゲーション。 */
describe("AppHeader and Breadcrumb", () => {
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
});
