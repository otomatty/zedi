// @vitest-environment happy-dom
import { getByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { Kbd } from "./Kbd";

/** Semantic keyboard input. / キーボード入力の意味付け。 */
describe("Kbd", () => {
  it("marks shortcuts as keyboard input", () => {
    const container = document.createElement("div");
    render(<Kbd>Ctrl+K</Kbd>, container);

    const shortcut = getByText(container, "Ctrl+K");
    expect(shortcut.localName).toBe("kbd");
    expect(shortcut.classList.contains("z-kbd")).toBe(true);
  });
});
