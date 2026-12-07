import { describe, expect, it } from "vitest";
import { colorToken, noteColorToken, noteHome, noteInitial, personColor } from "./notePresentation";

describe("noteColorToken", () => {
  it.each([1, 2, 3, 4])("uses the chosen color %i", (color) => {
    expect(noteColorToken({ id: "any", color })).toBe(`var(--person-${color})`);
  });

  it("falls back to the color derived from the id when none is chosen", () => {
    for (const id of ["a", "b", "note-3", "研究"]) {
      expect(noteColorToken({ id, color: null })).toBe(colorToken(id));
    }
  });
});

describe("noteHome", () => {
  it("encodes the id", () => {
    expect(noteHome("a/b")).toBe("/n/a%2Fb");
  });
});

describe("noteInitial", () => {
  it.each([
    ["研究ノート", "研"],
    ["  abc", "a"],
    ["😀x", "😀"],
    ["   ", ""],
  ])("takes the first character of %j", (title, expected) => {
    expect(noteInitial(title)).toBe(expected);
  });
});

describe("colors derived from an id", () => {
  // 既存のノートの色が変わらないよう、いくつかの id の結果を固定する。
  it.each([
    ["a", 2],
    ["b", 3],
    ["c", 4],
    ["d", 1],
    ["ab", 2],
    ["note-1", 3],
    ["研究", 3],
  ])("gives %j the color number %i", (id, number) => {
    expect(colorToken(id)).toBe(`var(--person-${number})`);
    expect(personColor(id)).toBe(["#0f7c8c", "#b4531b", "#2b47b9", "#7c3aed"][number - 1]);
  });
});
