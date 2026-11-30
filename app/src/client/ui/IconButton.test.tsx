// @vitest-environment happy-dom
import { fireEvent, getByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { IconButton } from "./IconButton";

/** Named icon controls and optional ARIA state. / 名前付きアイコン操作と省略可能な ARIA 状態。 */
describe("IconButton", () => {
  it("provides an accessible name and reports explicit true and false states", () => {
    const container = document.createElement("div");
    const onClick = vi.fn();
    render(
      <IconButton
        icon="apps"
        label="移動する"
        expanded={false}
        pressed
        haspopup="dialog"
        variant="round"
        onClick={onClick}
      />,
      container,
    );
    const button = getByRole(container, "button", {
      name: "移動する",
      pressed: true,
      expanded: false,
    });

    fireEvent.click(button);

    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("can disable an action while it is unavailable", () => {
    const container = document.createElement("div");
    render(<IconButton icon="pin" label="ピン留め" disabled />, container);

    const button = getByRole(container, "button", { name: "ピン留め" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it("omits ARIA state attributes when the control has no such state", () => {
    const container = document.createElement("div");
    render(<IconButton icon="close" label="閉じる" />, container);

    const button = getByRole(container, "button", { name: "閉じる" });
    expect(button.getAttribute("aria-pressed")).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBeNull();
    expect(button.getAttribute("aria-haspopup")).toBeNull();
  });
});
