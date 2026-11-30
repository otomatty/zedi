// @vitest-environment happy-dom
import { getAllByRole, getByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { CardGrid, CardGridItem } from "./CardGrid";

/** Shared page grid and native list semantics. / 共通ページグリッドとリストの意味付け。 */
describe("CardGrid", () => {
  it("exposes a named list and preserves the order of its list items", () => {
    const container = document.createElement("div");
    render(
      <CardGrid label="関連ページ">
        <CardGridItem>
          <a href="/a">最初</a>
        </CardGridItem>
        <CardGridItem>
          <a href="/b">次</a>
        </CardGridItem>
      </CardGrid>,
      container,
    );

    const grid = getByRole(container, "list", { name: "関連ページ" });
    expect(grid.localName).toBe("ul");
    expect(grid.classList.contains("z-card-grid")).toBe(true);
    expect(getAllByRole(grid, "listitem").map((item) => item.localName)).toEqual(["li", "li"]);
    expect(getAllByRole(grid, "link").map((link) => link.getAttribute("href"))).toEqual([
      "/a",
      "/b",
    ]);
  });

  it("supports an unnamed list", () => {
    const container = document.createElement("div");
    render(
      <CardGrid>
        <CardGridItem>ページ</CardGridItem>
      </CardGrid>,
      container,
    );

    expect(getByRole(container, "list").getAttribute("aria-label")).toBeNull();
  });
});
