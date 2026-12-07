// @vitest-environment happy-dom
import { fireEvent, getAllByRole, getByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SuggestionList, type SuggestionDetail } from "./SuggestionList";

afterEach(() => document.body.replaceChildren());

function mount(props: {
  items?: string[];
  active?: number;
  detail?: (item: string) => SuggestionDetail;
  onPick?: (index: number) => void;
}) {
  const root = document.createElement("div");
  document.body.append(root);
  const onPick = props.onPick ?? vi.fn();
  render(
    <SuggestionList
      items={props.items ?? ["一", "二"]}
      active={props.active ?? 0}
      label={(item) => item}
      empty="なし"
      detail={props.detail}
      onPick={onPick}
    />,
    root,
  );
  return { root, onPick };
}

describe("SuggestionList", () => {
  it("says so when there is nothing to suggest", () => {
    const { root } = mount({ items: [] });
    expect(root.textContent).toBe("なし");
    expect(root.querySelector('[role="listbox"]')).toBeNull();
  });

  it("marks only the active item as selected", () => {
    const { root } = mount({ items: ["一", "二", "三"], active: 1 });
    const options = getAllByRole(getByRole(root, "listbox"), "option");
    expect(options.map((option) => option.getAttribute("aria-selected"))).toEqual([
      "false",
      "true",
      "false",
    ]);
  });

  it("is a plain option without detail", () => {
    const { root } = mount({});
    for (const option of getAllByRole(root, "option")) {
      expect(option.className).toBe("suggestion-option");
      expect(option.querySelector("svg, small")).toBeNull();
    }
  });

  it("adds the icon and the hint of an item that has them", () => {
    const { root } = mount({
      detail: (item) => (item === "二" ? { icon: "image", hint: "ファイル" } : {}),
    });
    const [plain, rich] = getAllByRole(root, "option");
    expect(plain?.className).toBe("suggestion-option");
    expect(rich?.className).toBe("suggestion-option with-detail");
    expect(rich?.querySelector("svg")).not.toBeNull();
    expect(rich?.querySelector("small")?.textContent).toBe("ファイル");
  });

  it("styles an item with only an icon, or only a hint, as detailed", () => {
    const { root } = mount({
      detail: (item) => (item === "一" ? { icon: "image" } : { hint: "ヒント" }),
    });
    const [iconOnly, hintOnly] = getAllByRole(root, "option");
    expect(iconOnly?.className).toBe("suggestion-option with-detail");
    expect(iconOnly?.querySelector("small")).toBeNull();
    expect(hintOnly?.className).toBe("suggestion-option with-detail");
    expect(hintOnly?.querySelector("svg")).toBeNull();
  });

  it("picks by mousedown without taking focus away from the editor", () => {
    const { root, onPick } = mount({});
    const second = getAllByRole(root, "option")[1] as HTMLElement;
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    fireEvent(second, down);
    expect(down.defaultPrevented).toBe(true);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(1);
  });
});
