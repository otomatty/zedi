// @vitest-environment happy-dom
import { getByRole, getByText, queryByLabelText, queryByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";
import { PageCard } from "./PageCard";

/** Page previews and marker precedence. / ページのプレビューとマーカーの優先順位。 */
describe("PageCard", () => {
  it("links to the page and uses a decorative thumbnail in place of the excerpt", () => {
    const container = document.createElement("div");
    render(
      <PageCard href="/page/a" title="旅行メモ" excerpt="非表示の抜粋" thumbnailUrl="/cover.png" />,
      container,
    );

    const card = getByRole(container, "link", { name: "旅行メモ" });
    const image = card.querySelector("img");
    expect(card.getAttribute("href")).toBe("/page/a");
    expect(card.getAttribute("data-variant")).toBe("page");
    expect(image?.getAttribute("alt")).toBe("");
    expect(image?.getAttribute("src")).toBe("/cover.png");
    expect(queryByText(card, "非表示の抜粋")).toBeNull();
  });

  it("renders all excerpt segments without introducing nested links when the thumbnail is absent", () => {
    const container = document.createElement("div");
    render(
      <PageCard
        href="/page/a"
        title="旅行メモ"
        thumbnailUrl={null}
        excerpt={[
          { text: "本文" },
          { text: "既存ページ", kind: "link" },
          { text: "未作成ページ", kind: "missing" },
        ]}
      />,
      container,
    );

    const card = getByRole(container, "link", { name: /旅行メモ/ });
    expect(getByText(card, "本文").textContent).toBe("本文");
    expect(getByText(card, "既存ページ").textContent).toBe("既存ページ");
    expect(getByText(card, "未作成ページ").textContent).toBe("未作成ページ");
    expect(card.querySelector("a, img")).toBeNull();
  });

  it("shows a plain excerpt and omits status markers by default", () => {
    const container = document.createElement("div");
    render(<PageCard href="/page/a" title="旅行メモ" excerpt="京都へ行く" />, container);

    const card = getByRole(container, "link", { name: /旅行メモ/ });
    expect(getByText(card, "京都へ行く").textContent).toBe("京都へ行く");
    expect(card.querySelector("[aria-label]")).toBeNull();
  });

  it.each(["bridge", "missing"] as const)("renders only the title for a %s card", (variant) => {
    const container = document.createElement("div");
    render(
      <PageCard
        href="/example"
        title="関連ページ"
        variant={variant}
        excerpt="抜粋"
        thumbnailUrl="/cover.png"
      />,
      container,
    );

    const card = getByRole(container, "link", { name: "関連ページ" });
    expect(card.getAttribute("data-variant")).toBe(variant);
    expect(card.textContent).toBe("関連ページ");
    expect(card.querySelector("img")).toBeNull();
  });

  it.each([
    { editor: { name: "葵" }, pinned: true, pending: true, label: "葵 が編集中" },
    { editor: null, pinned: true, pending: true, label: "ピン留め" },
    { editor: null, pinned: false, pending: true, label: "この端末だけに保存" },
  ])("uses a single marker with label $label", ({ editor, pinned, pending, label }) => {
    const container = document.createElement("div");
    render(
      <PageCard
        href="/page/a"
        title="旅行メモ"
        editingBy={editor}
        pinned={pinned}
        pending={pending}
      />,
      container,
    );

    const card = getByRole(container, "link", { name: /旅行メモ/ });
    const marker = queryByLabelText(card, label);
    expect(marker?.getAttribute("aria-label")).toBe(label);
    expect(
      card.querySelectorAll(
        '[aria-label$="が編集中"], [aria-label="ピン留め"], [aria-label="この端末だけに保存"]',
      ),
    ).toHaveLength(1);
  });

  it("uses the same initials and person color for the editor and their avatar", () => {
    const container = document.createElement("div");
    render(
      <>
        <Avatar name="葵" />
        <PageCard href="/page/a" title="旅行メモ" editingBy={{ name: "葵" }} />
      </>,
      container,
    );

    const avatar = getByRole(container, "img", { name: "葵" });
    const marker = getByRole(container, "img", { name: "葵 が編集中" });
    expect(marker.textContent).toBe("葵");
    const avatarInsideMarker = marker.matches(".z-avatar")
      ? marker
      : marker.querySelector<HTMLElement>(".z-avatar");
    expect(avatar.style.backgroundColor).toMatch(/^var\(--person-[1-4]\)$/);
    expect(avatarInsideMarker?.style.backgroundColor).toBe(avatar.style.backgroundColor);
  });
});
