import { describe, it, expect, vi } from "vitest";
import type { Editor } from "@tiptap/core";
import { slashCommandItems, filterSlashCommandItems } from "./slashCommandItems";

vi.mock("@/i18n", () => ({
  default: {
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
  },
}));

function makeEditorWithAllExtensions(): Editor {
  const extensions = [
    { name: "taskList" },
    { name: "table" },
    { name: "mermaid" },
    { name: "mathematics" },
    { name: "htmlArtifact" },
  ];
  return {
    extensionManager: { extensions },
  } as unknown as Editor;
}

const tFunction = (key: string) => key;

describe("slashCommandItems availability", () => {
  it("never offers the blocks removed with the desktop app", () => {
    const editor = makeEditorWithAllExtensions();
    const ids = filterSlashCommandItems(slashCommandItems, "", editor, tFunction).map((i) => i.id);

    expect(ids).not.toContain("executableCodeBlock");
    expect(ids).not.toContain("mcpResource");
  });

  it("offers the web blocks", () => {
    const editor = makeEditorWithAllExtensions();
    const ids = filterSlashCommandItems(slashCommandItems, "", editor, tFunction).map((i) => i.id);

    expect(ids).toContain("paragraph");
    expect(ids).toContain("heading2");
    expect(ids).toContain("table");
    expect(ids).toContain("mermaid");
  });
});

describe("slashCommandItems heading entries", () => {
  /** 見出し ID は実 level と 1:1 でなければならない（PR #777 で本文 schema が `levels: [2, 3, 4, 5]` になったため）。 */
  it("exposes heading2 through heading5 with matching levels and no legacy heading1", () => {
    const ids = slashCommandItems.map((i) => i.id);

    expect(ids).not.toContain("heading1");
    expect(ids).toContain("heading2");
    expect(ids).toContain("heading3");
    expect(ids).toContain("heading4");
    expect(ids).toContain("heading5");

    const captured: { level?: number } = {};
    const chain = {
      focus: () => chain,
      deleteRange: () => chain,
      setHeading: (attrs: { level: number }) => {
        captured.level = attrs.level;
        return chain;
      },
      run: () => true,
    };
    const editorStub = {
      chain: () => chain,
    } as unknown as Editor;

    for (const level of [2, 3, 4, 5] as const) {
      const item = slashCommandItems.find((i) => i.id === `heading${level}`);
      expect(item).toBeDefined();
      captured.level = undefined;
      item?.action(editorStub, { from: 0, to: 0 });
      expect(captured.level).toBe(level);
    }
  });
});
