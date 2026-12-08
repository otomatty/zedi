import { describe, expect, it } from "vitest";
import { AI_CONNECTED_PAGES_MAX, connectedPageIds } from "./connectedPages";
import type { ConnectionsResponse, PageCard } from "./types";

const card = (id: string): PageCard => ({
  id,
  title: id,
  preview: "",
  updatedAt: 0,
  pinned: false,
  thumbnailUrl: null,
});

const connections = (
  bridges: (string | null)[],
  backlinks: string[],
  outgoing: string[] = [],
): ConnectionsResponse => ({
  outgoing: outgoing.map((pageId) => ({ title: pageId, pageId })),
  groups: bridges.map((pageId, i) => ({ bridge: { title: `b${i}`, pageId }, pages: [] })),
  backlinks: backlinks.map(card),
  missing: [],
});

describe("connectedPageIds", () => {
  it("出ているリンク先、バックリンクの順に並べる", () => {
    expect(connectedPageIds(connections(["o1", "o2"], ["b1"]), "me")).toEqual(["o1", "o2", "b1"]);
  });

  it("ほかから参照されない出リンク先を、最初に並べる", () => {
    expect(connectedPageIds(connections(["g1"], ["b1"], ["o1", "o2"]), "me")).toEqual([
      "o1",
      "o2",
      "g1",
      "b1",
    ]);
  });

  it("出リンク先も、自分自身と重複を除く", () => {
    expect(connectedPageIds(connections(["o1"], [], ["me", "o1"]), "me")).toEqual(["o1"]);
  });

  it("ページのないリンク先・自分自身・重複を除く", () => {
    expect(connectedPageIds(connections([null, "me", "x"], ["x", "me", "y"]), "me")).toEqual([
      "x",
      "y",
    ]);
  });

  it("最大 5 ページまで", () => {
    expect(AI_CONNECTED_PAGES_MAX).toBe(5);
    const ids = connectedPageIds(connections(["a", "b", "c"], ["d", "e", "f", "g"]), "me");
    expect(ids).toEqual(["a", "b", "c", "d", "e"]);
  });
});
