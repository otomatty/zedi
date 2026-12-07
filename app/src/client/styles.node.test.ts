import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const clientRoot = import.meta.dirname;

/** Reads a file under `src/client` as text. */
function read(file: string): string {
  return readFileSync(join(clientRoot, file), "utf8");
}

/** Returns the value of a custom property declared in the CSS text. */
function customProperty(css: string, name: string): string | undefined {
  return new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
}

/** Lists every .css file below a directory (relative to `src/client`). */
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
