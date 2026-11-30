// @vitest-environment happy-dom
import { fireEvent, getByRole, getByText, queryByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { SearchTrigger } from "./SearchTrigger";

/** Search opening by activation. / 検索を開くボタン操作。 */
describe("SearchTrigger", () => {
  it("shows the default search prompt and shortcut on a button", () => {
    const container = document.createElement("div");
    const onOpen = vi.fn();
    render(<SearchTrigger onOpen={onOpen} />, container);
    const button = getByRole(container, "button", { name: /ページ・本文・コマンドを探す/ });

    fireEvent.click(button);

    expect(button.getAttribute("type")).toBe("button");
    expect(getByText(button, "⌘K").localName).toBe("kbd");
    expect(queryByRole(container, "textbox")).toBeNull();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("shows the caller's prompt and shortcut", () => {
    const container = document.createElement("div");
    render(
      <SearchTrigger placeholder="ノートを探す" shortcut="Ctrl+K" onOpen={vi.fn()} />,
      container,
    );

    const button = getByRole(container, "button", { name: /ノートを探す/ });
    expect(getByText(button, "Ctrl+K").localName).toBe("kbd");
  });
});
