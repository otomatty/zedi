// @vitest-environment happy-dom
import { getAllByRole, getByRole, getByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { AuthLayout } from "./AuthLayout";

/** Authentication progress and shared content. / 認証の進行状況と共通コンテンツ。 */
describe("AuthLayout", () => {
  it.each([
    ["google", "Google", []],
    ["verify", "確認", ["Google"]],
    ["notes", "ノートへ", ["Google", "確認"]],
  ] as const)("marks the current and completed steps in %s", (step, currentLabel, doneLabels) => {
    const container = document.createElement("div");
    render(
      <AuthLayout step={step}>
        <h1>認証画面</h1>
      </AuthLayout>,
      container,
    );

    const steps = getByRole(container, "list");
    const items = getAllByRole(steps, "listitem");
    const current = steps.querySelectorAll('[aria-current="step"]');
    expect(steps.localName).toBe("ol");
    expect(items).toEqual([
      getByText(steps, "Google").closest("li"),
      getByText(steps, "確認").closest("li"),
      getByText(steps, "ノートへ").closest("li"),
    ]);
    expect(Array.from(current, (marker) => marker.closest("li"))).toEqual([
      getByText(steps, currentLabel).closest("li"),
    ]);
    const completed = [...steps.querySelectorAll('[data-done="true"]')];
    expect(completed).toEqual(doneLabels.map((label) => getByText(steps, label).closest("li")));
    expect(steps.querySelectorAll('[data-done] svg[aria-hidden="true"]')).toHaveLength(
      doneLabels.length,
    );
  });

  it("renders the Zedi introduction and the supplied step content", () => {
    const container = document.createElement("div");
    render(
      <AuthLayout step="google">
        <button type="button">Google で続ける</button>
      </AuthLayout>,
      container,
    );

    expect(getByText(container, "Zedi").textContent).toBe("Zedi");
    expect(getByText(container, /書いたものが、\s*つながっていく。/).textContent).toMatch(
      /書いたものが、\s*つながっていく。/,
    );
    expect(getByText(container, "[リンク]").textContent).toBe("[リンク]");
    expect(container.querySelector(".auth-illustration")?.getAttribute("aria-hidden")).toBe("true");
    expect(getByRole(container, "button", { name: "Google で続ける" }).textContent).toBe(
      "Google で続ける",
    );
  });
});
