import { describe, expect, it } from "vitest";
import { SLASH_ITEMS, filterSlashItems } from "./slashItems";

describe("filterSlashItems", () => {
  it("returns every item for an empty query", () => {
    expect(filterSlashItems("")).toEqual(SLASH_ITEMS);
  });

  it("matches titles and keywords in English and Japanese", () => {
    expect(filterSlashItems("h1").map((i) => i.id)).toEqual(["heading1"]);
    expect(filterSlashItems("見出し").map((i) => i.id)).toEqual(["heading1", "heading2"]);
    expect(filterSlashItems("CODE").map((i) => i.id)).toEqual(["codeBlock"]);
  });

  it("returns nothing for an unknown command", () => {
    expect(filterSlashItems("unknown-command")).toEqual([]);
  });

  it("ends the list with the image item, shown with an icon and a hint", () => {
    expect(SLASH_ITEMS.at(-1)).toMatchObject({
      id: "image",
      title: "画像",
      icon: "image",
      hint: "ファイル・URL",
    });
    expect(SLASH_ITEMS.slice(0, -1).every((item) => !item.icon && !item.hint)).toBe(true);
  });

  it.each(["image", "img", "picture", "photo", "画像", "IMG"])(
    "finds the image item by %s",
    (query) => {
      expect(filterSlashItems(query).map((i) => i.id)).toEqual(["image"]);
    },
  );
});
