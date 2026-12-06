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

  it.each(["google", "verify", "notes"] as const)(
    "shows the logo and the network, and no text, on the left in %s",
    (step) => {
      const container = document.createElement("div");
      render(
        <AuthLayout step={step}>
          <button type="button">Google で続ける</button>
        </AuthLayout>,
        container,
      );

      const intro = container.querySelector(".auth-intro");
      if (!intro) throw new Error("no introduction");
      expect(intro.querySelector(".auth-brand")?.textContent).toBe("Zedi");
      expect(intro.querySelector(".auth-network")?.getAttribute("aria-hidden")).toBe("true");
      // Only the logo carries text; the network draws pictures.
      expect(intro.textContent).toBe("Zedi");
      expect(container.textContent).not.toContain("書いたものが");
      expect(container.textContent).not.toContain("2 つの鍵");
      expect(container.textContent).not.toContain("[リンク]");
      expect(intro.querySelector(".auth-headline, .auth-lead")).toBeNull();
      expect(getByRole(container, "button", { name: "Google で続ける" }).textContent).toBe(
        "Google で続ける",
      );
    },
  );
});
