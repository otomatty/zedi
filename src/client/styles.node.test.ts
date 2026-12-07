import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const clientRoot = import.meta.dirname;

function read(file: string): string {
  return readFileSync(join(clientRoot, file), "utf8");
}

function customProperty(css: string, name: string): string | undefined {
  return new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
}

function listCss(dir = ""): string[] {
  return readdirSync(join(clientRoot, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) return listCss(rel);
    return entry.name.endsWith(".css") ? [rel] : [];
  });
}

describe("font tokens", () => {
  const styles = read("styles.css");

  it("keeps headings in a sans-serif (gothic) stack", () => {
    const display = customProperty(styles, "--font-display");
    expect(display).toBeDefined();
    expect(display).not.toMatch(/Mincho/);
    expect(display).not.toMatch(/(^|[\s,])serif(\s*$|,)/);
    const sansOnly = /sans-serif/.test(display ?? "") || /var\(--font-body\)/.test(display ?? "");
    expect(sansOnly).toBe(true);
  });

  it("defines --font-quote as a Mincho serif stack", () => {
    const quote = customProperty(styles, "--font-quote");
    expect(quote).toContain('"Shippori Mincho B1"');
    expect(quote).toMatch(/,\s*serif$/);
  });

  it("uses --font-quote for the editor blockquote only", () => {
    const editor = read("pages/EditorPage.css");
    const rule = /\.editor-host \.prose blockquote\s*\{([^}]*)\}/.exec(editor)?.[1];
    expect(rule).toContain("var(--font-quote)");

    const users = listCss().filter((file) => read(file).includes("var(--font-quote)"));
    expect(users).toEqual([join("pages", "EditorPage.css")]);
    expect(editor.match(/var\(--font-quote\)/g)).toHaveLength(1);
  });

  it("still loads Shippori Mincho B1 for quotes", () => {
    expect(read("index.html")).toContain("Shippori+Mincho+B1");
  });
});

describe("editor images", () => {
  const rule = (css: string, selector: string) =>
    new RegExp(`${selector.replace(/[.>]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("shows the whole image: contained, never stretched, never upscaled, capped by the viewport", () => {
    const image = rule(read("editor/image.css"), ".editor-image > img");
    expect(image).toContain("object-fit: contain");
    expect(image).toContain("max-width: 100%");
    expect(image).toContain("height: auto");
    expect(image).toContain("max-height: min(70vh, 720px)");
    expect(image).not.toMatch(/(^|[\s;])width:/);
  });

  it("keeps the selection outline and toolbar anchored to the image itself", () => {
    const css = read("editor/image.css");
    expect(rule(css, ".editor-image")).toContain("width: fit-content");
    expect(rule(css, ".editor-image")).toContain("max-width: 100%");
  });
});
