// @vitest-environment happy-dom
import { fireEvent, getByRole, getByText, queryByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { Chip } from "./Chip";

/** Chip selection and count display. / チップの選択状態と件数表示。 */
describe("Chip", () => {
  it("displays a supplied zero count and delegates presses to the caller", () => {
    const container = document.createElement("div");
    const onClick = vi.fn();
    render(<Chip label="下書き" count={0} pressed={false} onClick={onClick} />, container);
    const button = getByRole(container, "button", { name: /下書き/, pressed: false });

    fireEvent.click(button);

    expect(getByText(button, "0").textContent).toBe("0");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("exposes a pressed chip without adding a count when omitted", () => {
    const container = document.createElement("div");
    render(<Chip label="すべて" pressed onClick={vi.fn()} />, container);

    expect(getByRole(container, "button", { name: "すべて", pressed: true }).textContent).toBe(
      "すべて",
    );
  });

  it("renders a static chip without exposing a button or pressed state", () => {
    const container = document.createElement("div");
    render(<Chip label="研究ノート" />, container);
    const chip = getByText(container, "研究ノート");

    expect(chip.classList.contains("z-chip-static-filled")).toBe(true);
    expect(queryByRole(container, "button")).toBeNull();
    expect(chip.hasAttribute("aria-pressed")).toBe(false);
  });

  it("marks an excluded static chip while keeping its label and count available", () => {
    const container = document.createElement("div");
    render(<Chip label="メンバー" count={2} tone="excluded" />, container);
    const chip = getByText(container, "メンバー");

    expect(chip.classList.contains("z-chip-static-excluded")).toBe(true);
    expect(getByText(chip, "2").textContent).toBe("2");
  });
});
