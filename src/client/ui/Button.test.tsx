// @vitest-environment happy-dom
import { fireEvent, getByRole, queryByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { Button, LinkButton } from "./Button";

describe("Button and LinkButton", () => {
  it("uses button type by default and forwards ARIA attributes", () => {
    const container = document.createElement("div");
    const onClick = vi.fn();
    render(
      <Button icon="plus" aria-label="ページを追加" aria-pressed={false} onClick={onClick}>
        追加
      </Button>,
      container,
    );
    const button = getByRole(container, "button", { name: "ページを追加", pressed: false });

    fireEvent.click(button);

    expect(button.getAttribute("type")).toBe("button");
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("appends a caller class to the variant classes", () => {
    const container = document.createElement("div");
    render(
      <Button variant="primary" size="sm" class="extra">
        追加
      </Button>,
      container,
    );

    expect(container.querySelector("button")?.className).toBe(
      "z-button z-button-primary z-button-sm extra",
    );
  });

  it("honors a disabled submit button without calling its handler", () => {
    const container = document.createElement("div");
    const onClick = vi.fn();
    render(
      <Button type="submit" disabled onClick={onClick}>
        保存
      </Button>,
      container,
    );
    const button = getByRole<HTMLButtonElement>(container, "button", { name: "保存" });

    button.click();

    expect(button.disabled).toBe(true);
    expect(button.type).toBe("submit");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("uses real link navigation for a styled link", () => {
    const container = document.createElement("div");
    render(
      <LinkButton href="/notes" variant="ghost" size="sm" icon="back">
        ノート
      </LinkButton>,
      container,
    );

    const link = getByRole(container, "link", { name: "ノート" });
    expect(link.getAttribute("href")).toBe("/notes");
    expect(link.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    expect(queryByRole(container, "button")).toBeNull();
  });
});
