// @vitest-environment happy-dom
import { getByText, queryByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { StatusPill } from "./StatusPill";

/** Localized states and a caller-provided status label. / 各状態のラベルと呼び出し元の上書き。 */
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
    expect(pill?.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      status === "error" ? "!" : "",
    );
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
