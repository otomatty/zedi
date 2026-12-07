import { describe, expect, it } from "vitest";
import { normalizePageKey } from "../realtime/pageIndex";
import {
  collectTitleKeyCandidates,
  repairTitleKeyStatements,
  titleKeyCandidatesSql,
  type TitleKeyCandidate,
} from "./titleKeyRepair";

const row = (id: string, title: string, title_key = title.trim().toLowerCase()) => ({
  id,
  title,
  title_key,
});

describe("repairTitleKeyStatements", () => {
  it("lowercases full-width letters, which SQLite lower() leaves alone", () => {
    const stale = "Ｙ．ｊｓ";
    expect(repairTitleKeyStatements([row("p1", stale, stale)], normalizePageKey)).toEqual([
      "UPDATE pages SET title_key = 'ｙ．ｊｓ' WHERE id = 'p1' AND title = 'Ｙ．ｊｓ';",
    ]);
  });

  it("trims full-width spaces, tabs and newlines around the title", () => {
    const title = "　Note\t\n";
    const [sql] = repairTitleKeyStatements([row("p1", title, "　note\t\n")], normalizePageKey);
    expect(sql).toContain("SET title_key = 'note' WHERE id = 'p1'");
    expect(sql).toContain("'\u3000Note' || char(9) || char(10)");
  });

  it("makes no statement for rows that already match, so a second run is empty", () => {
    expect(
      repairTitleKeyStatements(
        [row("p1", "  Hello "), row("p2", "ｙ．ｊｓ", normalizePageKey("ｙ．ｊｓ")), row("p3", "")],
        normalizePageKey,
      ),
    ).toEqual([]);
  });

  it("repairs an empty key left by the column default", () => {
    expect(repairTitleKeyStatements([row("p1", "Abc", "")], normalizePageKey)).toEqual([
      "UPDATE pages SET title_key = 'abc' WHERE id = 'p1' AND title = 'Abc';",
    ]);
  });

  it("doubles single quotes in the title, the key and the id", () => {
    expect(repairTitleKeyStatements([row("a'b", "It's Ａ", "it's Ａ")], normalizePageKey)).toEqual([
      "UPDATE pages SET title_key = 'it''s ａ' WHERE id = 'a''b' AND title = 'It''s Ａ';",
    ]);
  });

  it("writes NUL as char(0) so the statement text has no NUL", () => {
    const [sql] = repairTitleKeyStatements([row("p1", "Ａ\u0000B", "stale")], normalizePageKey);
    expect(sql).toContain("'ａ' || char(0) || 'b'");
    expect(sql).not.toContain("\u0000");
  });
});

describe("titleKeyCandidatesSql", () => {
  it("pages by seq: lower bound, order and limit are in the statement, and seq is selected", () => {
    const sql = titleKeyCandidatesSql(41, 500);
    expect(sql).toMatch(/^SELECT seq, id, title, title_key FROM pages /);
    expect(sql).toContain("seq > 41");
    expect(sql).toContain("ORDER BY seq LIMIT 500");
  });

  it("keeps the OR condition inside parentheses so the seq bound applies to both branches", () => {
    expect(titleKeyCandidatesSql(0, 1)).toMatch(
      /WHERE \(title GLOB '\*\[\^ -~\]\*' OR title_key <> lower\(trim\(title\)\)\) AND seq > 0/,
    );
  });

  it.each([
    [1.5, 10],
    [-1, 10],
    [Number.NaN, 10],
    [Number.POSITIVE_INFINITY, 10],
    [0, 0],
    [0, -3],
    [0, 2.5],
    [0, Number.NaN],
  ])("rejects afterSeq=%s limit=%s", (afterSeq, limit) => {
    expect(() => titleKeyCandidatesSql(afterSeq, limit)).toThrow();
  });
});

describe("collectTitleKeyCandidates", () => {
  const cand = (seq: number): TitleKeyCandidate => ({ seq, ...row(`p${seq}`, `T${seq}`) });

  it("reads page after page from the last seq and returns every row once", async () => {
    const all = [1, 3, 4, 8, 9].map(cand);
    const calls: [number, number][] = [];
    const rows = await collectTitleKeyCandidates((afterSeq, limit) => {
      calls.push([afterSeq, limit]);
      return all.filter((r) => r.seq > afterSeq).slice(0, limit);
    }, 2);
    expect(rows).toEqual(all);
    expect(calls).toEqual([
      [0, 2],
      [3, 2],
      [8, 2],
    ]);
  });

  it("reads once more when the last page is exactly full, then stops on the empty page", async () => {
    const all = [1, 2].map(cand);
    let reads = 0;
    const rows = await collectTitleKeyCandidates((afterSeq, limit) => {
      reads++;
      return all.filter((r) => r.seq > afterSeq).slice(0, limit);
    }, 2);
    expect(rows).toEqual(all);
    expect(reads).toBe(2);
  });

  it("returns nothing for no candidates after a single read", async () => {
    let reads = 0;
    expect(
      await collectTitleKeyCandidates(() => {
        reads++;
        return [];
      }, 5),
    ).toEqual([]);
    expect(reads).toBe(1);
  });
});
