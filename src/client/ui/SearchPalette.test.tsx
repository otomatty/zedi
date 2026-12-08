// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/query-core";
import {
  findAllByRole,
  findByRole,
  fireEvent,
  queryByRole,
  waitFor,
  within,
} from "@testing-library/dom";
import { render, useState } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { QueryClientContext } from "../lib/query";
import { SearchPalette, type SearchResult } from "./SearchPalette";

const result = (titles: string[]): SearchResult => ({
  items: titles.map((title, i) => ({ id: `p${i}`, title, preview: `メモ ${title}`, updatedAt: 0 })),
  offline: false,
  recentOnly: false,
});

interface HarnessProps {
  search: (query: string) => Promise<SearchResult>;
  onSelect?: (id: string) => void;
  onCreate?: (title: string) => void;
  onAskAi?: (query: string) => void;
  canCreate?: boolean;
}

function Harness({ search, onSelect, onCreate, onAskAi, canCreate }: HarnessProps) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && (
        <SearchPalette
          search={search}
          online
          noteTitle="研究ノート"
          canCreate={canCreate}
          onCreate={onCreate}
          onAskAi={onAskAi}
          onSelect={(page) => {
            onSelect?.(page.id);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function mount(search: HarnessProps["search"], props: Omit<HarnessProps, "search"> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientContext.Provider value={client}>
      <Harness search={search} {...props} />
    </QueryClientContext.Provider>,
    container,
  );
  return container;
}

describe("SearchPalette", () => {
  it("searches what is typed and lists the results", async () => {
    const search = vi.fn(async (query: string) => result(query ? [`${query} page`] : []));
    const container = mount(search);
    fireEvent.click(await findByRole(container, "button", { name: "open" }));

    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "知識" } });

    const options = await findAllByRole(container, "option");
    expect(options.map((o) => o.getAttribute("aria-label"))).toEqual(["知識 page"]);
    expect(options[0]?.classList.contains("palette-option")).toBe(true);
    expect(options[0]?.querySelector("mark")?.textContent).toBe("知識");
    expect(container.querySelector(".palette-note")?.textContent).toBe("研究ノート");
  });

  it("starts empty when reopened, so Enter cannot open a result of the previous search", async () => {
    // 入力欄だけ空で前回の結果が残ると、Enter で前回の結果に移動してしまう。
    // An empty input over the previous results would let Enter open one of them.
    const search = vi.fn(async (query: string) => result(query ? [`${query} page`] : []));
    const container = mount(search);
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    fireEvent.input(await findByRole(container, "combobox"), { target: { value: "知識" } });
    await findAllByRole(container, "option");
    fireEvent.keyDown(await findByRole(container, "combobox"), { key: "Escape" });
    await waitFor(() => expect(container.querySelector("dialog")).toBeNull());

    fireEvent.click(await findByRole(container, "button", { name: "open" }));

    const input = (await findByRole(container, "combobox")) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(container.querySelectorAll("[role=option]")).toHaveLength(0);
  });

  it("previews the selected result and opens that page", async () => {
    const onSelect = vi.fn();
    const container = mount(async () => result(["知識 A", "知識 B"]), { onSelect });
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "知識" } });
    await findByRole(container, "heading", { name: "知識 A" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const heading = await findByRole(container, "heading", { name: "知識 B" });
    expect(heading.parentElement?.querySelector("mark")?.textContent).toBe("知識");
    fireEvent.click(await findByRole(container, "button", { name: "開く" }));
    expect(onSelect).toHaveBeenCalledWith("p1");
  });

  it("does not open a previous result while a new term is debouncing", async () => {
    const onSelect = vi.fn();
    const onCreate = vi.fn();
    const container = mount(async (query) => result([`${query} page`]), { onSelect, onCreate });
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "知識" } });
    await findByRole(container, "option", { name: "知識 page" });
    fireEvent.input(input, { target: { value: "研究" } });
    await waitFor(() => expect(input.getAttribute("aria-activedescendant")).toBeNull());
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();
    await findByRole(container, "option", { name: "研究 page" });
  });

  it("offers keyboard-selectable commands when a query has no results", async () => {
    const onCreate = vi.fn();
    const onAskAi = vi.fn();
    const container = mount(async () => result([]), { onCreate, onAskAi });
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "C++" } });
    const commands = await findByRole(container, "group", { name: "コマンド" });
    expect(
      await within(commands).findByRole("option", { name: "「C++」というページを作る" }),
    ).toBeDefined();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCreate).toHaveBeenCalledWith("C++");
    fireEvent.click(await within(commands).findByRole("option", { name: "AI の画面を開く" }));
    expect(onAskAi).toHaveBeenCalledWith("C++");
  });

  it("hides page creation for viewers and reports a local search", async () => {
    const container = mount(async () => ({ ...result(["C++ Notes"]), offline: true }), {
      canCreate: false,
      onCreate: vi.fn(),
      onAskAi: vi.fn(),
    });
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    fireEvent.input(await findByRole(container, "combobox"), { target: { value: "C++" } });
    await findByRole(container, "option", { name: "AI の画面を開く" });
    expect(queryByRole(container, "option", { name: "「C++」というページを作る" })).toBeNull();
    const row = await findByRole(container, "option", { name: "C++ Notes" });
    expect(row.querySelector("mark")?.textContent).toBe("C++");
    expect(container.querySelector("footer")?.textContent).toContain("オフライン");
  });

  it("tells the user the search covers only recent pages, and only for such a result", async () => {
    const container = mount(async (query) => ({
      ...result([`${query} page`]),
      recentOnly: query.length <= 2,
    }));
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    const input = await findByRole(container, "combobox");
    expect(container.querySelector("footer")?.textContent).not.toContain("1,000");

    fireEvent.input(input, { target: { value: "AI" } });
    await findByRole(container, "option", { name: "AI page" });
    const footer = container.querySelector("footer");
    expect(footer?.textContent).toContain(
      "2 文字以下の語は、最近更新した 1,000 ページから探しています",
    );
    expect(footer?.querySelector(".palette-offline")).not.toBeNull();

    fireEvent.input(input, { target: { value: "AIメモ" } });
    await findByRole(container, "option", { name: "AIメモ page" });
    expect(container.querySelector("footer")?.textContent).not.toContain("1,000");
  });

  it("drops the notice while searching and when the search fails", async () => {
    let fail = false;
    const container = mount(async (query) => {
      if (fail) throw new Error("boom");
      return { ...result([`${query} page`]), recentOnly: true };
    });
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "AI" } });
    await findByRole(container, "option", { name: "AI page" });
    expect(container.querySelector("footer")?.textContent).toContain("1,000");

    fail = true;
    fireEvent.input(input, { target: { value: "BI" } });
    await waitFor(() => expect(container.textContent).toContain("検索中"));
    expect(container.querySelector("footer")?.textContent).not.toContain("1,000");
    await waitFor(() => expect(container.textContent).toContain("検索できませんでした"));
    expect(container.querySelector("footer")?.textContent).not.toContain("1,000");
  });

  it("shows only the offline notice for a local search", async () => {
    const container = mount(async () => ({ ...result(["AI"]), offline: true }));
    fireEvent.click(await findByRole(container, "button", { name: "open" }));
    fireEvent.input(await findByRole(container, "combobox"), { target: { value: "AI" } });
    await findByRole(container, "option", { name: "AI" });
    expect(container.querySelector("footer")?.textContent).not.toContain("1,000");
  });
});
