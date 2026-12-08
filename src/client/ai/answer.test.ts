import { describe, expect, it } from "vitest";
import {
  DRAFT_MARKER,
  MARK_CLOSE,
  MARK_OPEN,
  citedLines,
  cutUnits,
  previousTurn,
  composeText,
  draftBody,
  draftInfo,
  splitAnswer,
  stripMarks,
  titleResolver,
} from "./answer";
import type { ConnectionsResponse } from "../../shared/types";

const mark = (...ns: number[]) => `${MARK_OPEN}${ns.join(",")}${MARK_CLOSE}`;

describe("composeText", () => {
  it("text と mark を並べ、mark は番号つきの印にする", () => {
    expect(composeText([{ text: "A" }, { ns: [1, 2] }, { text: "B" }])).toBe(`A${mark(1, 2)}B`);
  });
});

describe("stripMarks", () => {
  it("引用の印だけを取り除く", () => {
    expect(stripMarks(`行${mark(1)}です${mark(2, 3)}。[1]`)).toBe("行です。[1]");
  });
});

describe("splitAnswer", () => {
  it("区切りの行がなければ全部が返事で、下書きはない", () => {
    expect(splitAnswer("こんにちは\n続き", false)).toEqual({
      reply: "こんにちは\n続き",
      draft: null,
    });
  });

  it("区切りの行で返事と下書きに分ける", () => {
    const text = `まとめます。\n${DRAFT_MARKER}\n# 題\n本文`;
    expect(splitAnswer(text, false)).toEqual({ reply: "まとめます。", draft: "# 題\n本文" });
  });

  it("区切りの行の前後の空白と、下書き前の空行は無視する", () => {
    const text = `返事\n\n  ${DRAFT_MARKER}  \n\n\n# 題`;
    expect(splitAnswer(text, false)).toEqual({ reply: "返事", draft: "# 題" });
  });

  it("文中に区切りの文字列があっても、行がそれだけでなければ分けない", () => {
    const text = `これは ${DRAFT_MARKER} の説明`;
    expect(splitAnswer(text, false).draft).toBeNull();
  });

  it("最初の区切りで分け、下書きの中の 2 つ目は下書きの一部", () => {
    const text = `a\n${DRAFT_MARKER}\nb\n${DRAFT_MARKER}\nc`;
    expect(splitAnswer(text, false).draft).toBe(`b\n${DRAFT_MARKER}\nc`);
  });

  it("書いている途中は、区切りになりかけの末尾を隠す", () => {
    expect(splitAnswer("返事\n===下", true).reply).toBe("返事");
    expect(splitAnswer("返事\n===下書き===", true)).toEqual({ reply: "返事", draft: "" });
    expect(splitAnswer("返事\n===下", false).reply).toBe("返事\n===下");
  });

  it("下書きの前の空行とインデントは落とし、本文の途中の空白は残す", () => {
    expect(splitAnswer(`返事\n${DRAFT_MARKER}\n\n  \n  # 題\n  本文`, false).draft).toBe(
      "# 題\n  本文",
    );
  });

  it("書いている途中、区切りの後ろの空白が付いても隠す。末尾が改行だけなら何も隠さない", () => {
    expect(splitAnswer("返事\n===下書  ", true).reply).toBe("返事");
    expect(splitAnswer("返事\n", true).reply).toBe("返事\n");
  });

  it("書き終わるまで下書きが空でも null ではなく空文字", () => {
    expect(splitAnswer(`返事\n${DRAFT_MARKER}\n`, true).draft).toBe("");
  });

  it("途中でも区切りと無関係な末尾は隠さない", () => {
    expect(splitAnswer("返事\nです", true).reply).toBe("返事\nです");
  });
});

describe("draftInfo", () => {
  it("1 行目の # をタイトルにし、空でない行とリンクの数を数える", () => {
    const draft = `# 1日目の行程\n\n嵐山 [[旅行の計画]]\n- 昼 [[京都の宿]] と [[旅行の計画]]${mark(1)}\n`;
    expect(draftInfo(draft)).toEqual({ title: "1日目の行程", lines: 3, links: 2 });
  });

  it("# 行がなければ最初の行をタイトルにし、なければ「無題」", () => {
    expect(draftInfo("題だけ\n本文").title).toBe("題だけ");
    expect(draftInfo("## 小見出し\n本文").title).toBe("小見出し");
    expect(draftInfo("").title).toBe("無題");
  });

  it("空行は数えず、先頭の空行を飛ばしてタイトルにする。# の後ろの空白はなくてもよい", () => {
    expect(draftInfo("\n  \n# 題  \n\n本文")).toMatchObject({ title: "題", lines: 2 });
    expect(draftInfo("#題").title).toBe("題");
    expect(draftInfo("題 #タグ").title).toBe("題 #タグ");
  });

  it("タイトルは UTF-16 で 200 単位までに切る。ちょうど 200 はそのまま、ペアは割らない", () => {
    expect(draftInfo(`# ${"あ".repeat(300)}`).title).toBe("あ".repeat(200));
    expect(draftInfo(`# ${"あ".repeat(200)}`).title).toBe("あ".repeat(200));
    const title = draftInfo(`# ${"😀".repeat(150)}`).title;
    expect(title).toBe("😀".repeat(100));
    expect(title.length).toBe(200);
    expect(draftInfo(`# ${"a".repeat(199)}😀`).title).toBe("a".repeat(199));
  });

  it("タイトルから引用の印を除く", () => {
    expect(draftInfo(`# 題${mark(1)}\n本文`).title).toBe("題");
  });
});

describe("cutUnits", () => {
  it("単位数以内なら変えず、超えるときは文字の境目で切る", () => {
    expect(cutUnits("abc", 3)).toBe("abc");
    expect(cutUnits("ab😀", 3)).toBe("ab");
    expect(cutUnits("ab😀", 4)).toBe("ab😀");
  });
});

describe("previousTurn", () => {
  const turn = (request: string, ...parts: ({ text: string } | { ns: number[] })[]) => ({
    request,
    parts,
  });

  it("依頼と答え(下書きを含む)を渡し、引用の印は除く", () => {
    const previous = previousTurn(
      turn("まとめて", { text: `返事\n${DRAFT_MARKER}\n# 題` }, { ns: [1] }, { text: "本文" }),
    );
    expect(previous).toEqual({ request: "まとめて", answer: `返事\n${DRAFT_MARKER}\n# 題本文` });
  });

  it("答えが空(失敗したターンなど)なら付けない", () => {
    expect(previousTurn(turn("x"))).toBeUndefined();
    expect(previousTurn(turn("x", { text: "  \n" }, { ns: [1] }))).toBeUndefined();
  });

  it("答えは 8,000 文字までで、長いときは末尾側を残す。ペアは割らない", () => {
    const long = `${"あ".repeat(100)}${"い".repeat(8000)}`;
    expect(previousTurn(turn("x", { text: long }))?.answer).toBe("い".repeat(8000));
    expect(previousTurn(turn("x", { text: "あ".repeat(8000) }))?.answer).toHaveLength(8000);
    const emoji = previousTurn(turn("x", { text: "😀".repeat(5000) }))?.answer ?? "";
    expect(emoji).toBe("😀".repeat(4000));
  });

  it("依頼は 2,000 文字まで", () => {
    expect(previousTurn(turn("あ".repeat(2500), { text: "a" }))?.request).toHaveLength(2000);
  });
});

describe("draftBody", () => {
  it("1 行目(タイトル)と引用の印を除く", () => {
    expect(draftBody(`\n# 題${mark(1)}\n\n本文${mark(2)}\n- 項目\n`)).toBe("本文\n- 項目");
  });

  it("空白だけの行は、タイトルの前なら読み飛ばす", () => {
    expect(draftBody("  \n# 題\n本文")).toBe("本文");
  });

  it("タイトルだけなら空", () => {
    expect(draftBody("# 題")).toBe("");
  });
});

describe("citedLines", () => {
  it("今のページの引用だけを行ごとにまとめる(to は含まない)", () => {
    const cites = [
      { n: 1, pageId: "me", from: 1, to: 3 },
      { n: 2, pageId: "other", from: 0, to: 9 },
      { n: 3, pageId: "me", from: 2, to: 3 },
    ];
    expect(citedLines(cites, "me")).toEqual([
      { line: 1, ns: [1] },
      { line: 2, ns: [1, 3] },
    ]);
  });
});

describe("citedLines の並び", () => {
  it("行番号の小さい順(数として)に並べる", () => {
    const cites = [
      { n: 1, pageId: "me", from: 10, to: 11 },
      { n: 2, pageId: "me", from: 2, to: 3 },
      { n: 3, pageId: "me", from: 5, to: 6 },
    ];
    expect(citedLines(cites, "me").map((c) => c.line)).toEqual([2, 5, 10]);
  });
});

describe("titleResolver", () => {
  const connections: ConnectionsResponse = {
    backlinks: [
      { id: "b1", title: "Back", preview: "", updatedAt: 0, pinned: false, thumbnailUrl: null },
    ],
    groups: [
      {
        bridge: { title: "Bridge", pageId: "g1" },
        pages: [
          {
            id: "g2",
            title: "Child",
            preview: "",
            updatedAt: 0,
            pinned: false,
            thumbnailUrl: null,
          },
        ],
      },
      { bridge: { title: "No page", pageId: null }, pages: [] },
    ],
    outgoing: [{ title: "Only me", pageId: "o1" }],
    missing: [],
  };

  it("大文字小文字と前後の空白を無視してページ id を返す", () => {
    const resolve = titleResolver(connections);
    expect(resolve(" bridge ")).toBe("g1");
    expect(resolve("CHILD")).toBe("g2");
    expect(resolve("back")).toBe("b1");
    expect(resolve("only me")).toBe("o1");
  });

  it("同じ名前は、出リンク先、つながりのあるページ、バックリンクの順に先のものを使う", () => {
    const card = (id: string) => ({
      id,
      title: "Dup",
      preview: "",
      updatedAt: 0,
      pinned: false,
      thumbnailUrl: null,
    });
    const resolve = titleResolver({
      outgoing: [{ title: "Dup", pageId: "first" }],
      groups: [{ bridge: { title: "dup", pageId: "second" }, pages: [card("third")] }],
      backlinks: [card("fourth")],
      missing: [],
    });
    expect(resolve("DUP")).toBe("first");
  });

  it("知らない名前や、ページのない名前、つながりが読めていないときは null", () => {
    expect(titleResolver(connections)("No page")).toBeNull();
    expect(titleResolver(connections)("x")).toBeNull();
    expect(titleResolver(undefined)("Bridge")).toBeNull();
  });
});
