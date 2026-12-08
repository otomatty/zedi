// @vitest-environment happy-dom
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { BrandMark, Icon, type IconName } from "./Icon";

describe("Icon and BrandMark", () => {
  it.each([
    ["search", "circle", 1],
    ["grid", "rect", 4],
    ["list", "circle", 3],
    ["more", "circle", 3],
    ["apps", "circle", 9],
    ["image", "path", 1],
    ["fingerprint", "path", 1],
    ["phone", "rect", 1],
    ["key", "circle", 1],
    ["download", "path", 1],
    ["face", "circle", 3],
    ["info", "circle", 1],
    ["signOut", "path", 1],
    ["edit", "path", 1],
    ["upload", "path", 1],
    ["swap", "path", 1],
    ["altText", "rect", 1],
    ["altText", "path", 1],
    ["summary", "path", 1],
    ["draft", "path", 2],
    ["question", "circle", 1],
    ["offline", "circle", 1],
    ["alert", "circle", 1],
    ["retry", "path", 1],
    ["stop", "rect", 1],
    ["eye", "circle", 1],
  ] as const)("renders the expected %s geometry", (name: IconName, element, count) => {
    const container = document.createElement("div");
    render(<Icon name={name} />, container);

    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg?.getAttribute("width")).toBe("18");
    expect(svg?.getAttribute("height")).toBe("18");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.querySelectorAll(element)).toHaveLength(count);
  });

  it("supports a custom icon size and uses a fixed 30px brand mark", () => {
    const container = document.createElement("div");
    render(
      <>
        <Icon name="plus" size={24} />
        <BrandMark />
      </>,
      container,
    );

    const [icon, brand] = container.querySelectorAll("svg");
    expect(icon?.getAttribute("width")).toBe("24");
    expect(icon?.getAttribute("stroke")).toBe("currentColor");
    expect(icon?.getAttribute("stroke-width")).toBe("1.8");
    expect(brand?.getAttribute("width")).toBe("30");
    expect(brand?.getAttribute("viewBox")).toBe("0 0 28 28");
    expect(brand?.getAttribute("aria-hidden")).toBe("true");
    expect(brand?.querySelector("path")?.getAttribute("d")).toBe("M11.5 8H8.5v12h3M16.5 8h3v12h-3");
  });
});
