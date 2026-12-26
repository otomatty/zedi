// @vitest-environment happy-dom
import { findByRole, fireEvent, getAllByRole, waitFor } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette";

const items = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
  { id: "c", label: "Gamma" },
];

function mount(
  props: {
    onSelect?: (item: { id: string }) => void;
    onClose?: () => void;
    showPreview?: boolean;
  } = {},
) {
  const container = document.createElement("div");
  document.body.append(container);
  const onSelect = vi.fn(props.onSelect);
  const onClose = vi.fn(props.onClose);
  render(
    <CommandPalette
      open
      items={items}
      onSelect={onSelect}
      onClose={onClose}
      showPreview={props.showPreview}
    />,
    container,
  );
  return { container, onSelect, onClose };
}

const selectedLabel = (container: HTMLElement) =>
  getAllByRole(container, "option")
    .find((o) => o.getAttribute("aria-selected") === "true")
    ?.getAttribute("aria-label");

describe("CommandPalette", () => {
  it.each([
    { showPreview: true, classes: ["palette-content", "palette-content-with-preview"] },
    { showPreview: false, classes: ["palette-content"] },
  ])(
    "sets the content classes when showPreview is $showPreview",
    async ({ showPreview, classes }) => {
      const { container } = mount({ showPreview });
      await findByRole(container, "combobox");
      const content = container.querySelector(".palette-results")?.parentElement;
      expect(Array.from(content?.classList ?? [])).toEqual(classes);
    },
  );

  it("opens as a modal dialog with every item and the first one active", async () => {
    const { container } = mount();
    const input = await findByRole(container, "combobox");
    expect(container.querySelector("dialog")?.open).toBe(true);
    expect(getAllByRole(container, "option").map((o) => o.getAttribute("aria-label"))).toEqual([
      "Alpha",
      "Beta",
      "Gamma",
    ]);
    expect(selectedLabel(container)).toBe("Alpha");
    expect(input.getAttribute("aria-activedescendant")).toBe(
      getAllByRole(container, "option")[0]?.id,
    );
  });

  it("filters options as the user types", async () => {
    const { container } = mount();
    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "et" } });
    await waitFor(() =>
      expect(getAllByRole(container, "option").map((o) => o.getAttribute("aria-label"))).toEqual([
        "Beta",
      ]),
    );
  });

  it("moves the active option with arrow keys and selects it with Enter", async () => {
    const { container, onSelect } = mount();
    const input = await findByRole(container, "combobox");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    await waitFor(() => expect(selectedLabel(container)).toBe("Beta"));
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    await waitFor(() => expect(selectedLabel(container)).toBe("Gamma"));
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(items[2]);
  });

  it("selects an option on click and closes on Escape", async () => {
    const { container, onSelect, onClose } = mount();
    await findByRole(container, "combobox");
    fireEvent.click(getAllByRole(container, "option")[1] as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith(items[1]);
    fireEvent.keyDown(await findByRole(container, "combobox"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter and Escape to the input method during composition", async () => {
    const { container, onSelect, onClose } = mount();
    const input = await findByRole(container, "combobox");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("CommandPalette with server-side search", () => {
  it("shows the keyboard shortcut on the selected row only", async () => {
    const { container } = mount();
    const input = await findByRole(container, "combobox");
    const alpha = await findByRole(container, "option", { name: "Alpha" });
    const beta = await findByRole(container, "option", { name: "Beta" });
    expect(alpha.querySelector("kbd")?.textContent).toBe("Enter");
    expect(beta.querySelector("kbd")).toBeNull();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    await waitFor(() => expect(beta.querySelector("kbd")?.textContent).toBe("Enter"));
    expect(alpha.querySelector("kbd")).toBeNull();
  });

  it("reports the query and shows the given items without filtering them locally", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const onQueryChange = vi.fn();
    render(
      <CommandPalette
        open
        items={items}
        filterLocally={false}
        onQueryChange={onQueryChange}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
      container,
    );
    const input = await findByRole(container, "combobox");
    fireEvent.input(input, { target: { value: "zzz" } });
    expect(onQueryChange).toHaveBeenCalledWith("zzz");
    await waitFor(() => expect(getAllByRole(container, "option")).toHaveLength(3));
  });
});
