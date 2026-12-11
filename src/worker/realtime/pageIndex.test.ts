import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { extractPageIndex } from "./pageIndex";

function element(name: string, attrs: Record<string, string> = {}) {
  const node = new Y.XmlElement(name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function buildDoc(...children: Y.XmlElement[]): Y.Doc {
  const doc = new Y.Doc();
  doc.getXmlFragment("default").insert(0, children);
  return doc;
}

describe("extractPageIndex", () => {
  it("returns empty metadata for an empty document", () => {
    expect(extractPageIndex(new Y.Doc())).toEqual({ links: [], tags: [], thumbnailUrl: null });
  });

  it("collects nested WikiLinks and marked tags in document order with normalized unique keys", () => {
    const paragraph = element("paragraph");
    const nested = element("blockquote");
    const text = new Y.XmlText();
    text.applyDelta([
      { insert: "plain #ignored " },
      { insert: "#Äpfel", attributes: { tag: {} } },
      { insert: " / " },
      { insert: "#Zebra", attributes: { tag: {}, bold: {} } },
      { insert: " / " },
      { insert: "#äpfel", attributes: { tag: {} } },
      { insert: " / " },
      { insert: "#", attributes: { tag: {} } },
    ]);
    paragraph.insert(0, [
      element("wikiLink", { title: "  Zäta\t", targetId: "ignored" }),
      text,
      element("wikiLink", { title: "  " }),
      element("wikiLink", { title: "Alpha" }),
    ]);
    nested.insert(0, [element("wikiLink", { title: "ZÄTA" }), element("wikiLink")]);

    const index = extractPageIndex(buildDoc(paragraph, nested));
    expect({ ...index, links: index.links.map(({ key, title }) => ({ key, title })) }).toEqual({
      links: [
        { key: "zäta", title: "Zäta" },
        { key: "alpha", title: "Alpha" },
      ],
      tags: [
        { key: "äpfel", tag: "Äpfel" },
        { key: "zebra", tag: "Zebra" },
      ],
      thumbnailUrl: null,
    });
  });

  it("keeps the first link for each key and normalized target ID pair in document order", () => {
    const doc = buildDoc(
      element("wikiLink", { title: "First" }),
      element("wikiLink", { title: "FIRST", targetId: "invalid" }),
      element("wikiLink", { title: "first", targetId: "ABCDEF00-1234-4ABC-8DEF-000000000001" }),
      element("wikiLink", { title: "FIRST", targetId: "abcdef00-1234-4abc-8def-000000000001" }),
      element("wikiLink", { title: "first", targetId: "abcdef00-1234-4abc-8def-000000000002" }),
      element("wikiLink", { title: "Invalid", targetId: "not-a-uuid" }),
      element("wikiLink", { title: "Unselected" }),
    );

    expect(extractPageIndex(doc).links).toEqual([
      { key: "first", title: "First", targetId: null },
      { key: "first", title: "first", targetId: "abcdef00-1234-4abc-8def-000000000001" },
      { key: "first", title: "first", targetId: "abcdef00-1234-4abc-8def-000000000002" },
      { key: "invalid", title: "Invalid", targetId: null },
      { key: "unselected", title: "Unselected", targetId: null },
    ]);
  });

  it("keeps a single tag when part of the marked text has additional formatting", () => {
    const paragraph = element("paragraph");
    const text = new Y.XmlText();
    text.applyDelta([
      { insert: "#Z", attributes: { tag: {} } },
      { insert: "ebra", attributes: { tag: {}, bold: {} } },
    ]);
    paragraph.insert(0, [text]);

    expect(extractPageIndex(buildDoc(paragraph)).tags).toEqual([{ key: "zebra", tag: "Zebra" }]);
  });

  it.each(["https://example.com/card.png", "/uploads/card.png"])(
    "takes the first image when its src is %s",
    (src) => {
      expect(
        extractPageIndex(
          buildDoc(element("image", { src }), element("image", { src: "/uploads/second.png" })),
        ).thumbnailUrl,
      ).toBe(src);
    },
  );

  it.each([
    "http://example.com/card.png",
    "//example.com/card.png",
    "/\\example.com/card.png",
    "/\t/example.com/card.png",
    "javascript:alert(1)",
    "https://",
    "",
  ])("leaves the thumbnail empty when the first image src is %s", (src) => {
    expect(
      extractPageIndex(
        buildDoc(element("image", { src }), element("image", { src: "/uploads/second.png" })),
      ).thumbnailUrl,
    ).toBeNull();
  });
});
