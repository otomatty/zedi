// @vitest-environment happy-dom
import { fireEvent, getByRole, waitFor } from "@testing-library/dom";
import { render, useState } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { ToggleGroup } from "./ToggleGroup";

const options = [
  { value: "grid", label: "グリッド", icon: "grid", iconOnly: true },
  { value: "list", label: "リスト", icon: "list" },
] as const;

/** Accessible options and controlled value transitions. / 選択肢の名前と制御された値の遷移。 */
describe("ToggleGroup", () => {
  it("changes only when a different option is pressed", async () => {
    const container = document.createElement("div");
    const onChange = vi.fn();
    function ViewSwitch() {
      const [value, setValue] = useState<"grid" | "list">("grid");
      return (
        <ToggleGroup
          label="表示方法"
          options={[...options]}
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      );
    }
    render(<ViewSwitch />, container);
    const group = getByRole(container, "group", { name: "表示方法" });
    const grid = getByRole(group, "button", { name: "グリッド", pressed: true });
    const list = getByRole(group, "button", { name: "リスト", pressed: false });

    fireEvent.click(grid);
    expect(onChange).not.toHaveBeenCalled();
    expect(grid.textContent).toBe("");

    fireEvent.click(list);
    await waitFor(() => expect(list.getAttribute("aria-pressed")).toBe("true"));
    expect(grid.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(list);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("list");
  });
});
