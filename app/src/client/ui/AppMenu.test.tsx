// @vitest-environment happy-dom
import {
  findByRole,
  fireEvent,
  getByRole,
  getByText,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import { flushSync, render, useState } from "hono/jsx/dom";
import { afterEach, describe, expect, it } from "vitest";
import { AppMenu, type AppMenuItem } from "./AppMenu";

const items: AppMenuItem[] = [
  { href: "/home", label: "ホーム", icon: "page", current: true },
  { href: "/settings", label: "設定", icon: "settings", tone: "accent" },
];
const notes = [
  { href: "/notes/a", label: "日記", initial: "日", color: "#0f7c8c", current: true },
  { href: "/notes/b", label: "旅行", initial: "旅", color: "#b4531b", sharedBy: "葵" },
];

let unmount: (() => void) | undefined;

function mount(defaultOpen = false, withNotes = true) {
  const container = document.createElement("div");
  document.body.append(container);
  const noteProps = withNotes ? { notes, newNoteHref: "/notes/new", allNotesHref: "/notes" } : {};
  function Fixture() {
    const [mounted, setMounted] = useState(true);
    unmount = () => flushSync(() => setMounted(false));
    return mounted ? (
      <>
        <button type="button">メニューの外</button>
        <AppMenu items={items} defaultOpen={defaultOpen} {...noteProps} />
      </>
    ) : null;
  }
  render(<Fixture />, container);
  const trigger = getByRole(container, "button", { name: "移動先のメニュー" });
  return { container, trigger };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.replaceChildren();
});

/** Launcher navigation and dismissal paths. / ナビゲーションメニューのリンクと閉じ方。 */
describe("AppMenu", () => {
  it("toggles a labeled dialog and reflects expanded state on the trigger", async () => {
    const { container, trigger } = mount();
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(queryByRole(container, "dialog", { name: "移動先" })).toBeNull();

    fireEvent.click(trigger);
    await findByRole(container, "dialog", { name: "移動先" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(trigger);
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
    expect(queryByRole(container, "dialog", { name: "移動先" })).toBeNull();
  });

  it("shows current destinations, the initials, and the note shortcuts", async () => {
    const { container } = mount(true);
    const menu = await findByRole(container, "dialog", { name: "移動先" });

    expect(getByRole(menu, "link", { name: "ホーム", current: "page" }).getAttribute("href")).toBe(
      "/home",
    );
    expect(getByRole(menu, "link", { name: /日記/, current: "page" }).getAttribute("href")).toBe(
      "/notes/a",
    );
    expect(getByRole(menu, "link", { name: /旅行/, current: false }).getAttribute("href")).toBe(
      "/notes/b",
    );
    expect(getByText(menu, "日").textContent).toBe("日");
    expect(getByRole(menu, "img", { name: "葵" }).textContent).toBe("葵");
    expect(getByRole(menu, "link", { name: "新しいノート" }).getAttribute("href")).toBe(
      "/notes/new",
    );
    expect(getByRole(menu, "link", { name: "すべてのノートを見る" }).getAttribute("href")).toBe(
      "/notes",
    );
  });

  it("closes on Escape from a tile and restores trigger focus", async () => {
    const { container, trigger } = mount(true);
    const tile = await findByRole(container, "link", { name: "設定" });
    tile.focus();

    fireEvent.keyDown(tile, { key: "Escape" });

    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
    expect(queryByRole(container, "dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on outside pointerdown and keeps the menu open on inside pointerdown", async () => {
    const { container, trigger } = mount(true);
    const tile = await findByRole(container, "link", { name: "設定" });

    flushSync(() => fireEvent.pointerDown(tile));
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.pointerDown(getByRole(container, "button", { name: "メニューの外" }));

    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
    expect(queryByRole(container, "dialog")).toBeNull();
  });

  it.each(["設定", /旅行/, "新しいノート", "すべてのノートを見る"])(
    "closes after choosing %s",
    async (name) => {
      const { container, trigger } = mount(true);
      const tile = await findByRole(container, "link", { name });

      // Send a click without Happy DOM's MouseEvent navigation side effect.
      const click = new Event("click", { bubbles: true, cancelable: true });
      const canFollowLink = fireEvent(tile, click);

      expect(canFollowLink).toBe(true);
      await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
      expect(queryByRole(container, "dialog")).toBeNull();
    },
  );

  it("does not render note shortcuts when their destination is absent", async () => {
    const { container } = mount(true, false);

    const menu = await findByRole(container, "dialog", { name: "移動先" });
    expect(queryByRole(menu, "link", { name: "新しいノート" })).toBeNull();
    expect(queryByRole(menu, "link", { name: "すべてのノートを見る" })).toBeNull();
  });
});
