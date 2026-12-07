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
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppMenu, type AppMenuItem } from "./AppMenu";
import { Dialog } from "./Dialog";

const items: AppMenuItem[] = [
  { href: "/home", label: "ホーム", icon: "page", current: true },
  { href: "/settings", label: "設定", icon: "settings", tone: "accent" },
];
const notes = [
  { href: "/notes/a", label: "日記", initial: "日", color: "#0f7c8c", current: true },
  { href: "/notes/b", label: "旅行", initial: "旅", color: "#b4531b", sharedBy: "葵" },
];

let unmount: (() => void) | undefined;

function mount(defaultOpen = false, withNotes = true, onNewNote = vi.fn()) {
  const container = document.createElement("div");
  document.body.append(container);
  const noteProps = withNotes ? { notes, onNewNote, allNotesHref: "/n" } : {};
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
    expect(getByRole(menu, "link", { name: "すべてのノートを見る" }).getAttribute("href")).toBe(
      "/n",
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

  it("returns focus to the menu button when the dialog opened from the new note tile is closed", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    function Fixture() {
      const [creating, setCreating] = useState(false);
      return (
        <>
          <AppMenu items={items} defaultOpen notes={notes} onNewNote={() => setCreating(true)} />
          {creating && <Dialog open title="新しいノート" onClose={() => setCreating(false)} />}
        </>
      );
    }
    render(<Fixture />, container);
    fireEvent.click(await findByRole(container, "button", { name: "新しいノート" }));
    const dialog = await findByRole(container, "dialog", { name: "新しいノート" });
    fireEvent.click(getByRole(dialog, "button", { name: "閉じる" }));
    await waitFor(() =>
      expect(queryByRole(container, "dialog", { name: "新しいノート" })).toBeNull(),
    );
    expect(document.activeElement).toBe(
      getByRole(container, "button", { name: "移動先のメニュー" }),
    );
    render(null, container);
  });

  it("opens the new note flow from a button tile and closes the menu", async () => {
    const onNewNote = vi.fn();
    const { container, trigger } = mount(true, true, onNewNote);
    const tile = await findByRole(container, "button", { name: "新しいノート" });
    expect(queryByRole(container, "link", { name: "新しいノート" })).toBeNull();

    fireEvent.click(tile);

    expect(onNewNote).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
  });

  it.each(["設定", /旅行/, "すべてのノートを見る"])("closes after choosing %s", async (name) => {
    const { container, trigger } = mount(true);
    const tile = await findByRole(container, "link", { name });

    // Send a click without Happy DOM's MouseEvent navigation side effect.
    const click = new Event("click", { bubbles: true, cancelable: true });
    const canFollowLink = fireEvent(tile, click);

    expect(canFollowLink).toBe(true);
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
    expect(queryByRole(container, "dialog")).toBeNull();
  });

  it("does not render note shortcuts when their destination is absent", async () => {
    const { container } = mount(true, false);

    const menu = await findByRole(container, "dialog", { name: "移動先" });
    expect(queryByRole(menu, "button", { name: "新しいノート" })).toBeNull();
    expect(queryByRole(menu, "link", { name: "すべてのノートを見る" })).toBeNull();
  });
});

describe("AppMenu note section", () => {
  function open(props: Partial<Parameters<typeof AppMenu>[0]>) {
    const container = document.createElement("div");
    document.body.append(container);
    render(<AppMenu items={items} defaultOpen {...props} />, container);
    return container;
  }
  const noteHeading = (container: HTMLElement) =>
    queryByRole(container, "heading", { name: "ノート" });

  it("has no note section when there is nothing to show", async () => {
    const container = open({});
    await findByRole(container, "dialog", { name: "移動先" });
    expect(noteHeading(container)).toBeNull();
  });

  it.each([
    ["only the link to all notes", { allNotesHref: "/n" }, false],
    ["only the new note button", { onNewNote: () => {} }, true],
    ["only note tiles", { notes }, true],
  ] as const)("shows the section with %s", async (_label, props, hasGrid) => {
    const container = open(props);
    await findByRole(container, "dialog", { name: "移動先" });
    expect(noteHeading(container)).not.toBeNull();
    expect(container.querySelectorAll(".z-app-menu-grid")).toHaveLength(hasGrid ? 2 : 1);
  });

  it("colors each note tile, and checks only the current note", async () => {
    const container = open({
      notes: [...notes, { href: "/notes/c", label: "雑記", initial: "雑", color: "#7c3aed" }],
    });
    const tile = async (name: RegExp) => await findByRole(container, "link", { name });
    const current = await tile(/日記/);
    const shared = await tile(/旅行/);
    const plain = await tile(/雑記/);
    const swatch = (el: HTMLElement) => el.querySelector(".z-app-menu-note-icon") as HTMLElement;
    expect(swatch(current).style.backgroundColor).toBe("#0f7c8c");
    expect(swatch(shared).style.backgroundColor).toBe("#b4531b");
    expect(swatch(plain).style.backgroundColor).toBe("#7c3aed");
    expect(current.querySelector("svg")).not.toBeNull();
    expect(shared.querySelector("svg")).toBeNull();
    expect(plain.querySelector("svg")).toBeNull();
  });
});
