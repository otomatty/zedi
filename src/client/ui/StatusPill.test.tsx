// @vitest-environment happy-dom
import { getByText, queryByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { StatusPill } from "./StatusPill";

describe("StatusPill", () => {
  it.each([
    ["synced", "同期済み"],
    ["connecting", "接続中"],
    ["local", "この端末に保存"],
    ["error", "作れませんでした"],
  ] as const)("shows the default label and state marker for %s", (status, label) => {
    const container = document.createElement("div");
    render(<StatusPill status={status} />, container);

    const pill = getByText(container, label).closest("[data-status]");
    expect(pill?.getAttribute("data-status")).toBe(status);
    expect(pill?.hasAttribute("data-quiet")).toBe(false);
    expect(pill?.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      status === "error" ? "!" : "",
    );
  });

  it("keeps a quiet synced label available to screen readers and on hover", () => {
    const container = document.createElement("div");
    render(<StatusPill status="synced" label="保存済み" testId="sync-status" quiet />, container);

    const label = getByText(container, "保存済み");
    const pill = label.closest('[data-testid="sync-status"]');
    expect(pill?.getAttribute("data-status")).toBe("synced");
    expect(pill?.hasAttribute("data-quiet")).toBe(true);
    expect(pill?.getAttribute("title")).toBe("保存済み");
    expect(pill?.textContent).toBe("保存済み");
    expect(label.classList.contains("z-visually-hidden")).toBe(true);
    expect(label.closest('[aria-hidden="true"]')).toBeNull();
  });

  it.each([
    ["connecting", "接続中"],
    ["local", "この端末に保存"],
    ["error", "作れませんでした"],
  ] as const)("shows the label and pill for %s in quiet mode", (status, label) => {
    const container = document.createElement("div");
    render(<StatusPill status={status} quiet />, container);

    const text = getByText(container, label);
    expect(text.closest("[data-status]")?.hasAttribute("data-quiet")).toBe(false);
    expect(text.closest(".z-visually-hidden")).toBeNull();
  });

  it("uses the custom text while keeping the requested status", () => {
    const container = document.createElement("div");
    render(<StatusPill status="error" label="保存に失敗" testId="sync-status" />, container);

    expect(
      getByText(container, "保存に失敗").closest("[data-status]")?.getAttribute("data-status"),
    ).toBe("error");
    expect(queryByText(container, "作れませんでした")).toBeNull();
    expect(container.querySelector("[data-testid=sync-status]")?.textContent).toBe("!保存に失敗");
  });
});
