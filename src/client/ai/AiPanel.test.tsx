// @vitest-environment happy-dom
import type { Editor } from "@tiptap/core";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { QueryClient } from "@tanstack/query-core";
import { createRoot } from "hono/jsx/dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConnectionsResponse } from "../../shared/types";
import { editorLines } from "../editor/aiCitations";
import { createEditor } from "../editor/createEditor";
import { QueryClientContext } from "../lib/query";
import { AiPanel, type AiPanelDeps, type AiPanelProps } from "./AiPanel";
import { DRAFT_MARKER, MARK_OPEN } from "./answer";
import { AiError, type AiHandlers } from "./askAi";

const card = (id: string, title: string) => ({
  id,
  title,
  preview: "",
  updatedAt: 0,
  pinned: false,
  thumbnailUrl: null,
});
const connections: ConnectionsResponse = {
  backlinks: [card("back", "京都の宿")],
  groups: [{ bridge: { title: "持ち物リスト", pageId: "bag" }, pages: [] }],
  outgoing: [],
  missing: [],
};

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

type Ask = (input: Parameters<AiPanelDeps["ask"]>[0], handlers: AiHandlers) => Promise<void>;

function setup(
  options: {
    ask?: Ask;
    usage?: { limit: number; remaining: number };
    props?: Partial<AiPanelProps>;
    deps?: Partial<AiPanelDeps>;
    content?: string;
  } = {},
) {
  const editorElement = document.createElement("div");
  document.body.append(editorElement);
  const editor: Editor = createEditor({ element: editorElement, searchTargets: async () => [] });
  editor.commands.setContent(options.content ?? "<p>一行目</p><p>二行目</p><p>三行目</p>");
  const container = document.createElement("div");
  document.body.append(container);
  const ask = vi.fn<Ask>(options.ask ?? (async () => {}));
  const deps: Partial<AiPanelDeps> = {
    ask: ask as AiPanelDeps["ask"],
    fetchUsage: vi.fn(async () => options.usage ?? { limit: 30, remaining: 27 }),
    createDraftPage: vi.fn(async () => ({ id: "new-page" })),
    navigate: vi.fn(),
    copy: vi.fn(async () => {}),
    ...options.deps,
  };
  const props: AiPanelProps = {
    pageId: "me",
    noteId: "note-1",
    pageTitle: "旅行の計画",
    readOnly: false,
    online: true,
    connections,
    getEditor: () => editor,
    onClose: vi.fn(),
    deps,
    ...options.props,
  };
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const root = createRoot(container);
  root.render(
    <QueryClientContext.Provider value={client}>
      <AiPanel {...props} />
    </QueryClientContext.Provider>,
  );
  let mounted = true;
  const unmount = () => {
    if (mounted) root.unmount();
    mounted = false;
  };
  cleanups.push(() => {
    unmount();
    editor.destroy();
    client.clear();
  });
  return { container, editor, deps, props, ask, invalidate, unmount, view: within(container) };
}

/** 答えと下書きを、引用つきで流す。 */
const answerWithDraft: Ask = async (_input, h) => {
  h.onText("1 日目をまとめます。");
  h.onCite({ n: 1, pageId: "me", title: "旅行の計画", from: 1, to: 2 });
  h.onMark([1]);
  h.onText(`\n${DRAFT_MARKER}\n# 1日目の行程\n\n嵐山を歩く。[[旅行の計画]]`);
  h.onCite({ n: 2, pageId: "back", title: "京都の宿", from: 0, to: 1 });
  h.onMark([2]);
  h.onText("\n- 宿は駅の近く");
  h.onDone(26);
};

const send = async (view: ReturnType<typeof within>, text: string) => {
  const box = (await view.findByRole("textbox", { name: "AI への依頼" })) as HTMLTextAreaElement;
  fireEvent.input(box, { target: { value: text } });
  // 入力は再描画を待ってから送る。
  await waitFor(() =>
    expect((view.getByRole("button", { name: "送る" }) as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.click(view.getByRole("button", { name: "送る" }));
};

describe("はじめて開いたとき", () => {
  it("説明と 3 つのきっかけ、文脈、残りの回数を出す", async () => {
    const { view } = setup();
    expect(view.getByRole("complementary", { name: "AI と書く" })).toBeTruthy();
    expect(
      view.getByText(/このページと、つながっている 2 ページだけを根拠に答えます/),
    ).toBeTruthy();
    expect(view.getByText("根拠にした行には番号を付けます", { exact: false })).toBeTruthy();
    for (const label of [
      "このページを 3 行にまとめて",
      "このページをもとに、新しいページを下書きして",
      "このページについて質問する",
    ]) {
      expect(view.getByText(label, { exact: false })).toBeTruthy();
    }
    expect(view.getByText("旅行の計画")).toBeTruthy();
    expect(view.getByText("つながる 2 ページ")).toBeTruthy();
    expect(await view.findByText(/今日あと 27 回/)).toBeTruthy();
    expect(view.getByText(/このノートの、読めるページだけを根拠にします/)).toBeTruthy();
  });

  it("つながるページがなければ、このページだけと言い、つながるチップは出さない", () => {
    const { view } = setup({
      props: { connections: { backlinks: [], groups: [], outgoing: [], missing: [] } },
    });
    expect(view.getByText(/^このページだけを根拠に答えます/)).toBeTruthy();
    expect(view.queryByText(/つながる/)).toBeNull();
  });

  it("閉じるボタンで onClose を呼ぶ", () => {
    const { view, props } = setup();
    fireEvent.click(view.getByRole("button", { name: "AI を閉じる" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("「新しいページを下書きして」は入力欄に書き込み、質問は入力欄を開くだけで、送らない", async () => {
    const { view, ask } = setup();
    fireEvent.click(
      view.getByText("このページをもとに、新しいページを下書きして", { exact: false }),
    );
    await waitFor(() =>
      expect(
        (view.getByRole("textbox", { name: "AI への依頼" }) as HTMLTextAreaElement).value,
      ).toBe("このページをもとに、新しいページを下書きして"),
    );
    fireEvent.click(view.getByText("このページについて質問する", { exact: false }));
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("答えを受け取る", () => {
  it("きっかけを押すと、今のページの行と依頼を送り、書いている途中は停止ボタンになる", async () => {
    let finish: () => void = () => {};
    const { view, ask } = setup({
      ask: (_input, h) =>
        new Promise<void>((resolve) => {
          h.onText("考え中の答え");
          finish = () => {
            h.onDone(26);
            resolve();
          };
        }),
    });
    fireEvent.click(view.getByText("このページを 3 行にまとめて", { exact: false }));
    expect(ask).toHaveBeenCalledTimes(1);
    const input = ask.mock.calls[0]?.[0];
    expect(input).toMatchObject({
      pageId: "me",
      request: "このページを 3 行にまとめて",
      lines: ["一行目", "二行目", "三行目"],
    });
    expect(
      await view.findByText("考えています…", { exact: false }).catch(() => null),
    ).toBeDefined();
    expect(await view.findByText("考え中の答え")).toBeTruthy();
    expect(view.getByRole("button", { name: "止める" })).toBeTruthy();
    expect(view.queryByRole("button", { name: "送る" })).toBeNull();
    expect((view.getByRole("textbox") as HTMLTextAreaElement).disabled).toBe(true);
    expect(view.getByPlaceholderText("書き終わるまでお待ちください")).toBeTruthy();
    finish();
    await waitFor(() => expect(view.getByRole("button", { name: "送る" })).toBeTruthy());
    expect(view.getByText(/今日あと 26 回/)).toBeTruthy();
  });

  it("答えの引用に上付きの番号、出典チップを出し、下書きカードに行数とリンク数を出す", async () => {
    const { view, container } = setup({ ask: answerWithDraft });
    await send(view, "1日目を下書きして");
    await view.findByText("下書き · 新しいページ");
    expect(view.getByText("1日目を下書きして")).toBeTruthy();
    const sups = [...container.querySelectorAll("sup.cite")].map((el) => el.textContent);
    expect(sups).toEqual(["1", "2"]);
    expect(container.querySelector(".ai-answer")?.textContent).toContain("1 日目をまとめます。");
    expect(container.querySelector(".ai-answer")?.textContent).not.toContain(DRAFT_MARKER);
    const chips = [...container.querySelectorAll(".src-chip")];
    expect(chips.map((chip) => chip.textContent)).toEqual(["1旅行の計画", "2京都の宿"]);
    expect(chips.map((chip) => chip.classList.contains("other"))).toEqual([false, true]);
    expect(container.querySelector(".draft-head")?.textContent).toContain("3 行 · リンク 1");
    expect(container.querySelector(".draft-body h1")?.textContent).toBe("1日目の行程");
    expect(container.querySelector(".draft-body")?.textContent).not.toContain(MARK_OPEN);
  });

  it("根拠にした今のページの行を、番号つきで強調する", async () => {
    const { view, editor } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    const marked = [...editor.view.dom.children].map((el) => el.getAttribute("data-cite"));
    expect(marked).toEqual([null, "1", null]);
  });

  it("今のページの出典チップを押すと、その行へスクロールして点滅し、ほかのページは移動する", async () => {
    const { view, editor, deps } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    const target = editor.view.dom.children[1] as HTMLElement;
    target.scrollIntoView = vi.fn();
    fireEvent.click(view.getByRole("button", { name: "1 旅行の計画" }));
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(target.classList.contains("flash")).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "2 京都の宿" }));
    expect(deps.navigate).toHaveBeenCalledWith("/notes/back");
  });

  it("スマホ幅では今のページの出典を押すとパネルを閉じてから行を見せる", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { view, props, editor } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    (editor.view.dom.children[1] as HTMLElement).scrollIntoView = vi.fn();
    fireEvent.click(view.getByRole("button", { name: "1 旅行の計画" }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("Enter で送り、Shift+Enter と変換中の Enter は送らない", async () => {
    const { view, ask } = setup();
    const box = await view.findByRole<HTMLTextAreaElement>("textbox", { name: "AI への依頼" });
    fireEvent.input(box, { target: { value: "質問です" } });
    await waitFor(() =>
      expect(view.getByRole<HTMLButtonElement>("button", { name: "送る" }).disabled).toBe(false),
    );
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(ask).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0].request).toBe("質問です");
    await waitFor(() => expect(box.value).toBe(""));
  });

  it("空の依頼は送れない", async () => {
    const { view, ask } = setup();
    const submit = await view.findByRole<HTMLButtonElement>("button", { name: "送る" });
    expect(submit.disabled).toBe(true);
    fireEvent.input(view.getByRole("textbox"), { target: { value: "   " } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(submit.disabled).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("止めると、そこまでの答えを残して、もう一度送れる", async () => {
    const { view } = setup({
      ask: (input, h) =>
        new Promise<void>((_resolve, reject) => {
          h.onText("途中まで");
          input.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
      deps: { fetchUsage: vi.fn(async () => ({ limit: 30, remaining: 26 })) },
    });
    fireEvent.click(view.getByText("このページを 3 行にまとめて", { exact: false }));
    await view.findByText("途中まで");
    fireEvent.click(view.getByRole("button", { name: "止める" }));
    await waitFor(() => expect(view.getByRole("button", { name: "送る" })).toBeTruthy());
    expect(view.getByText("途中まで")).toBeTruthy();
    expect(view.queryByRole("alert")).toBeNull();
  });
});

describe("下書きの操作", () => {
  async function withDraft(options: Parameters<typeof setup>[0] = {}) {
    const ctx = setup({ ask: answerWithDraft, ...options });
    await send(ctx.view, "1日目を下書きして");
    await ctx.view.findByText("下書き · 新しいページ");
    return ctx;
  }

  it("「ページとして作る」は、タイトルと本文(タイトル行と引用の印を除く)で作り、今のページにリンク行を足す", async () => {
    const { view, deps, editor, invalidate } = await withDraft();
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    await view.findByText("「1日目の行程」を作り、このページからリンクしました");
    const create = vi.mocked(deps.createDraftPage as NonNullable<AiPanelDeps["createDraftPage"]>);
    const input = create.mock.calls[0]?.[0];
    expect(input?.noteId).toBe("note-1");
    expect(input?.title).toBe("1日目の行程");
    expect(JSON.stringify(input?.nodes)).not.toContain(MARK_OPEN);
    expect(JSON.stringify(input?.nodes)).toContain('"type":"wikiLink"');
    expect(JSON.stringify(input?.nodes)).toContain("嵐山を歩く。");
    expect(JSON.stringify(input?.nodes)).not.toContain("# 1日目");
    expect(editorLines(editor).at(-1)).toBe("[[1日目の行程]]");
    expect(editor.getHTML()).toContain('targetid="new-page"');
    expect(view.getByRole("link", { name: "開く" }).getAttribute("href")).toBe("/notes/new-page");
    expect(view.queryByRole("button", { name: "ページとして作る" })).toBeNull();
    expect(view.getByText("ページにしました", { exact: false })).toBeTruthy();
    expect(view.getByRole("button", { name: "書き直す" })).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["pages", "note-1"] });
  });

  it("[[ページ名]] は、つながるページなら id つきのリンクにする", async () => {
    const { view, deps } = await withDraft({
      ask: async (_i, h) => {
        h.onText(`答え\n${DRAFT_MARKER}\n# 題\n\n[[京都の宿]] と [[新しい名前]]`);
        h.onDone(1);
      },
    });
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    await view.findByText("「題」を作り、このページからリンクしました");
    const create = vi.mocked(deps.createDraftPage as NonNullable<AiPanelDeps["createDraftPage"]>);
    const links = JSON.stringify(create.mock.calls[0]?.[0].nodes);
    expect(links).toContain('"title":"京都の宿","targetId":"back"');
    expect(links).toContain('"title":"新しい名前","targetId":null');
  });

  it("作れなければエラーを出し、リンク行は足さず、もう一度作れる", async () => {
    const createDraftPage = vi
      .fn()
      .mockRejectedValueOnce(new Error("x"))
      .mockResolvedValueOnce({ id: "p2" });
    const { view, editor } = await withDraft({ deps: { createDraftPage } });
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    expect(await view.findByText("ページを作れませんでした。")).toBeTruthy();
    expect(editorLines(editor)).toEqual(["一行目", "二行目", "三行目"]);
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    await view.findByText("「1日目の行程」を作り、このページからリンクしました");
    expect(view.queryByText("ページを作れませんでした。")).toBeNull();
  });

  it("ページは作れたが下書きを書けなかったら、そのページを開くリンクを出し、下書きはコピーできる", async () => {
    const { DraftWriteError } = await import("./createDraftPage");
    const createDraftPage = vi.fn().mockRejectedValue(new DraftWriteError("half", new Error("x")));
    const { view, editor, deps } = await withDraft({ deps: { createDraftPage } });
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    expect(
      await view.findByText("ページは作りましたが、下書きを書き込めませんでした。"),
    ).toBeTruthy();
    expect(view.getByRole("link", { name: "開く" }).getAttribute("href")).toBe("/notes/half");
    expect(view.queryByText("ページを作れませんでした。")).toBeNull();
    expect(editorLines(editor)).toEqual(["一行目", "二行目", "三行目"]);
    expect(view.getByRole("button", { name: "ページとして作る" })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "コピー" }));
    await view.findByText("コピーしました");
    expect(vi.mocked(deps.copy as NonNullable<AiPanelDeps["copy"]>)).toHaveBeenCalled();
  });

  it("「このページに挿入」はカーソルのあるブロックの後ろ(なければ末尾)に、印を除いて入れる", async () => {
    const { view, editor } = await withDraft();
    fireEvent.click(view.getByRole("button", { name: "このページに挿入" }));
    const lines = editorLines(editor);
    expect(lines.slice(0, 3)).toEqual(["一行目", "二行目", "三行目"]);
    expect(lines.slice(3, 6)).toEqual([
      "1日目の行程",
      "嵐山を歩く。[[旅行の計画]]",
      "宿は駅の近く",
    ]);
    expect(lines.join("")).not.toContain(MARK_OPEN);
    expect(editor.getHTML()).toContain("<h1>1日目の行程</h1>");
    expect(await view.findByText("挿入しました")).toBeTruthy();
  });

  it("「書き直す」は同じ依頼に別の書き方の指示を付けて送り直し、前の答えと置き換える", async () => {
    const { view, ask } = await withDraft();
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    expect(ask.mock.calls[1]?.[0].request).toBe("1日目を下書きして(前とは別の書き方で)");
    await view.findByText("1日目を下書きして(前とは別の書き方で)");
    expect(view.queryByText("1日目を下書きして")).toBeNull();
    expect(view.getAllByText("下書き · 新しいページ")).toHaveLength(1);
  });

  it("2,000 文字の依頼でも、書き直しは 2,000 文字に収める", async () => {
    const long = "あ".repeat(2000);
    const { view, ask } = setup({ ask: answerWithDraft });
    await send(view, long);
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    const request = ask.mock.calls[1]?.[0].request ?? "";
    expect(request.length).toBe(2000);
    expect(request.endsWith("(前とは別の書き方で)")).toBe(true);
  });
});

describe("書き直しと、続けての依頼", () => {
  it("書き直しが 429 で断られたら、元の答えと下書きをそのまま残す", async () => {
    let calls = 0;
    const { view } = setup({
      ask: async (input, h) => {
        calls += 1;
        if (calls === 1) return answerWithDraft(input, h);
        throw new AiError("limit");
      },
    });
    await send(view, "下書きして");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await view.findByText("今日はここまでです(30 回)。");
    expect(view.getByText("下書き · 新しいページ")).toBeTruthy();
    expect(view.getByText("1 日目をまとめます。", { exact: false })).toBeTruthy();
    expect(view.getAllByText("下書きして", { selector: ".ai-ask" })).toHaveLength(1);
  });

  it("書き直しが 503 や通信失敗で受け付けられなかったときも、元の答えを残し、失敗も出す", async () => {
    let calls = 0;
    const { view } = setup({
      ask: async (input, h) => {
        calls += 1;
        if (calls === 1) return answerWithDraft(input, h);
        throw new AiError("unavailable");
      },
    });
    await send(view, "下書きして");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await view.findByRole("alert");
    expect(view.getByText("下書き · 新しいページ")).toBeTruthy();
  });

  it("書き直しが受け付けられて答えが届けば、前の答えと置き換える", async () => {
    const { view } = setup({ ask: answerWithDraft });
    await send(view, "下書きして");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await waitFor(() => expect(view.getAllByText("下書き · 新しいページ")).toHaveLength(1));
    expect(
      view.getAllByText("下書きして(前とは別の書き方で)", { selector: ".ai-ask" }),
    ).toHaveLength(1);
    expect(view.queryByText("下書きして", { selector: ".ai-ask" })).toBeNull();
  });

  it("続けての依頼には、直前のターンの依頼と答え(引用の印なし)を付ける。最初は付けない", async () => {
    const { view, ask } = setup({ ask: answerWithDraft });
    await send(view, "最初の依頼");
    await view.findByText("下書き · 新しいページ");
    expect(ask.mock.calls[0]?.[0].previous).toBeUndefined();
    await send(view, "二つ目の依頼");
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    const previous = ask.mock.calls[1]?.[0].previous;
    expect(previous?.request).toBe("最初の依頼");
    expect(previous?.answer).toContain("1 日目をまとめます。");
    expect(previous?.answer).toContain(DRAFT_MARKER);
    expect(previous?.answer).not.toContain(MARK_OPEN);
  });

  it("書き直しには、置き換える前のターンの、さらに前のターンを付ける。なければ付けない", async () => {
    const { view, ask } = setup({ ask: answerWithDraft });
    await send(view, "最初の依頼");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    expect(ask.mock.calls[1]?.[0].previous).toBeUndefined();
    await waitFor(() => expect(view.queryByText("考えています…")).toBeNull());
    await send(view, "二つ目の依頼");
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(view.queryByText("考えています…")).toBeNull());
    const rewrites = view.getAllByRole("button", { name: "書き直す" });
    fireEvent.click(rewrites[1] as HTMLElement);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(4));
    expect(ask.mock.calls[3]?.[0].previous?.request).toBe("最初の依頼(前とは別の書き方で)");
  });
});

describe("後始末と細かい動き", () => {
  it("答えが伸びるたびに、いちばん下までスクロールする(パーツの数が同じでも)", async () => {
    let release: () => void = () => undefined;
    let push: (text: string) => void = () => undefined;
    const { view, container } = setup({
      ask: (_i, h) =>
        new Promise<void>((resolve) => {
          push = h.onText;
          release = resolve;
        }),
    });
    const heights = { value: 100 };
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => heights.value,
    });
    try {
      fireEvent.click(view.getByText("このページを 3 行にまとめて", { exact: false }));
      await view.findByText("考えています…");
      push("あ");
      await waitFor(() => expect(container.querySelector(".ai-body")?.scrollTop).toBe(100));
      heights.value = 250;
      push("い");
      await waitFor(() => expect(container.querySelector(".ai-body")?.scrollTop).toBe(250));
    } finally {
      delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
      release();
    }
  });

  it("残りが 0 回のまま日本時間の 0 時をまたいだら、回数を取り直して入力できるようにする", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      vi.setSystemTime(Date.UTC(2026, 0, 1, 14, 59, 0));
      const fetchUsage = vi
        .fn()
        .mockResolvedValueOnce({ limit: 30, remaining: 0 })
        .mockResolvedValue({ limit: 30, remaining: 30 });
      const { view } = setup({ deps: { fetchUsage } });
      await vi.advanceTimersByTimeAsync(0);
      expect(await view.findByText("今日はここまでです(30 回)。")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(60_500);
      expect(fetchUsage).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(fetchUsage).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(view.queryByText("今日はここまでです(30 回)。")).toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });

  it("パネルを閉じるとタイマーも止まる", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const fetchUsage = vi.fn(async () => ({ limit: 30, remaining: 0 }));
      const { unmount } = setup({ deps: { fetchUsage } });
      await vi.advanceTimersByTimeAsync(0);
      unmount();
      await vi.advanceTimersByTimeAsync(2 * 86_400_000);
      expect(fetchUsage).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("閉じたあとに、中断された問い合わせが強調を戻さない。止めるボタンなら途中の答えは残る", async () => {
    let push: (cite: boolean) => void = () => undefined;
    const { view, editor, unmount } = setup({
      ask: (input, h) =>
        new Promise<void>((_resolve, reject) => {
          push = (cite) => {
            h.onText("途中");
            if (cite) h.onCite({ n: 1, pageId: "me", title: "旅行の計画", from: 0, to: 1 });
          };
          input.signal.addEventListener("abort", () => {
            // 中断のあとに、遅れて届いた分が強調を付け直そうとする。
            push(true);
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    });
    fireEvent.click(view.getByText("このページを 3 行にまとめて", { exact: false }));
    await view.findByText("考えています…");
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor.view.dom.querySelectorAll(".cited")).toHaveLength(0);
  });

  it("コピーに失敗したら「コピーしました」を出さず、失敗を伝える", async () => {
    const copy = vi.fn(async () => {
      throw new Error("denied");
    });
    const { view } = setup({ ask: answerWithDraft, props: { readOnly: true }, deps: { copy } });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "コピー" }));
    expect(await view.findByText("コピーできませんでした")).toBeTruthy();
    expect(view.queryByText("コピーしました")).toBeNull();
  });

  it("引用を押して付けた強調は、スマホ幅でパネルが閉じて外れても消えない。閉じたとき自分が付けた強調だけ外す", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { view, editor, unmount } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    (editor.view.dom.children[1] as HTMLElement).scrollIntoView = vi.fn();
    fireEvent.click(view.getByRole("button", { name: "1 旅行の計画" }));
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(editor.view.dom.querySelectorAll(".cited").length).toBeGreaterThan(0);
    expect(editor.view.dom.querySelectorAll(".flash").length).toBeGreaterThan(0);
  });

  it("答えを流している間の強調は、閉じるときに外す", async () => {
    const { view, editor, unmount } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    expect(editor.view.dom.querySelectorAll(".cited").length).toBeGreaterThan(0);
    unmount();
    await waitFor(() => expect(editor.view.dom.querySelectorAll(".cited")).toHaveLength(0));
  });
});

describe("操作の細かい決まり", () => {
  it("長いページでも、送る行は 20,000 文字以内の先頭からの行で、並びは保たれる", async () => {
    const paragraphs = Array.from(
      { length: 1000 },
      (_, i) => `<p>${String(i).padStart(3, "0")}${"あ".repeat(97)}</p>`,
    );
    const { view, ask } = setup({ ask: answerWithDraft, content: paragraphs.join("") });
    await send(view, "x");
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    const lines = ask.mock.calls[0]?.[0].lines ?? [];
    expect(lines).toHaveLength(200);
    expect(lines.join("").length).toBe(20_000);
    expect(lines[0]?.startsWith("000")).toBe(true);
    expect(lines.at(-1)?.startsWith("199")).toBe(true);
  });

  it("答えを流している間は、続けて送らない", async () => {
    const { view, ask } = setup({ ask: () => new Promise<void>(() => undefined) });
    fireEvent.click(view.getByText("このページを 3 行にまとめて", { exact: false }));
    await view.findByText("考えています…");
    fireEvent.keyDown(view.getByRole("textbox"), { key: "Enter" });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("書き直しを受け付けられる前に止めると、元の答えがそのまま戻る", async () => {
    let calls = 0;
    const { view } = setup({
      ask: (input, h) => {
        calls += 1;
        if (calls === 1) return answerWithDraft(input, h);
        return new Promise<void>((_resolve, reject) => {
          input.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
      },
    });
    await send(view, "下書きして");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await view.findByText("考えています…");
    fireEvent.click(view.getByRole("button", { name: "止める" }));
    await waitFor(() => expect(view.queryByText("考えています…")).toBeNull());
    expect(view.getByText("下書き · 新しいページ")).toBeTruthy();
    expect(view.getAllByText("下書きして", { selector: ".ai-ask" })).toHaveLength(1);
    expect(view.queryByText("下書きして(前とは別の書き方で)", { selector: ".ai-ask" })).toBeNull();
  });

  it("失敗や中断のあとは、残りの回数を読み直す。成功のあとは読み直さない", async () => {
    let fail = true;
    const fetchUsage = vi.fn(async () => ({ limit: 30, remaining: 20 }));
    const { view } = setup({
      ask: async (input, h) => {
        if (fail) throw new AiError("failed");
        return answerWithDraft(input, h);
      },
      deps: { fetchUsage },
    });
    await view.findByText(/今日あと 20 回/);
    await send(view, "一つ目");
    await view.findByText("答えを作れませんでした。");
    await waitFor(() => expect(fetchUsage).toHaveBeenCalledTimes(2));
    fail = false;
    await send(view, "二つ目");
    await view.findByText("下書き · 新しいページ");
    expect(fetchUsage).toHaveBeenCalledTimes(2);
  });

  it("ページを作ったあと、ページ一覧とつながりを取り直す。新しい依頼で作成の表示は消える", async () => {
    const { view, invalidate } = setup({ ask: answerWithDraft });
    await send(view, "一つ目");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    await view.findByText("「1日目の行程」を作り、このページからリンクしました");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["connections"] });
    await send(view, "二つ目");
    await waitFor(() =>
      expect(view.queryByText("「1日目の行程」を作り、このページからリンクしました")).toBeNull(),
    );
  });

  it("作る処理の途中は、押し直しても 2 回作らない", async () => {
    let finish: (page: { id: string }) => void = () => undefined;
    const createDraftPage = vi.fn(
      () => new Promise<{ id: string }>((resolve) => (finish = resolve)),
    );
    const { view } = setup({ ask: answerWithDraft, deps: { createDraftPage } });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    const button = view.getByRole("button", { name: "ページとして作る" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(createDraftPage).toHaveBeenCalledTimes(1));
    finish({ id: "p" });
    await view.findByText("「1日目の行程」を作り、このページからリンクしました");
  });

  it("作れなかった表示は、新しい依頼で消える。コピーが失敗したあと成功したら失敗の表示は消える", async () => {
    const copy = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined);
    const createDraftPage = vi.fn().mockRejectedValue(new Error("x"));
    const { view } = setup({
      ask: answerWithDraft,
      props: { readOnly: false },
      deps: { copy, createDraftPage },
    });
    await send(view, "一つ目");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    await view.findByText("ページを作れませんでした。");
    await send(view, "二つ目");
    await waitFor(() => expect(view.queryByText("ページを作れませんでした。")).toBeNull());
  });

  it("コピーが失敗したあとに成功したら、失敗の表示は消える", async () => {
    const copy = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined);
    const { view } = setup({ ask: answerWithDraft, props: { readOnly: true }, deps: { copy } });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "コピー" }));
    await view.findByText("コピーできませんでした");
    fireEvent.click(view.getByRole("button", { name: "コピー" }));
    await view.findByText("コピーしました");
    expect(view.queryByText("コピーできませんでした")).toBeNull();
  });
});

describe("操作の細かい決まり(続き)", () => {
  it("パネルを閉じると、続いている問い合わせを止める", async () => {
    let aborted = false;
    const { view, unmount } = setup({
      ask: (input) =>
        new Promise<void>((_resolve, reject) => {
          input.signal.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    });
    fireEvent.click(view.getByText("このページを 3 行にまとめて", { exact: false }));
    await view.findByText("考えています…");
    unmount();
    await waitFor(() => expect(aborted).toBe(true));
  });

  it("PC の幅では、今のページの出典を押してもパネルは閉じない", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { view, props, editor } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    (editor.view.dom.children[1] as HTMLElement).scrollIntoView = vi.fn();
    fireEvent.click(view.getByRole("button", { name: "1 旅行の計画" }));
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("挿入は、今のエディタの本文に入り、挿入しましたと出す", async () => {
    const { view, editor } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "このページに挿入" }));
    await view.findByText("挿入しました");
    expect(editorLines(editor).length).toBeGreaterThan(3);
  });
});

describe("2 回目のレビューの指摘", () => {
  it.each(["failed", "refused"] as const)(
    "書き直しが途中まで流れたあとに %s になっても、元の下書きを残す",
    async (kind) => {
      let calls = 0;
      const { view } = setup({
        ask: async (input, h) => {
          calls += 1;
          if (calls === 1) return answerWithDraft(input, h);
          h.onText("書き直しの途中");
          throw new AiError(kind);
        },
      });
      await send(view, "下書きして");
      await view.findByText("下書き · 新しいページ");
      fireEvent.click(view.getByRole("button", { name: "書き直す" }));
      await view.findByRole("alert");
      expect(view.getByText("下書き · 新しいページ")).toBeTruthy();
      expect(view.getByText("1 日目をまとめます。", { exact: false })).toBeTruthy();
    },
  );

  it("書き直しを止めるボタンで止めたとき、途中まで流れていればその答えを残す", async () => {
    let calls = 0;
    const { view } = setup({
      ask: (input, h) => {
        calls += 1;
        if (calls === 1) return answerWithDraft(input, h);
        return new Promise<void>((_resolve, reject) => {
          h.onText("書き直しの途中");
          input.signal.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
      },
    });
    await send(view, "下書きして");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "書き直す" }));
    await view.findByText("書き直しの途中");
    fireEvent.click(view.getByRole("button", { name: "止める" }));
    await waitFor(() => expect(view.getByRole("button", { name: "送る" })).toBeTruthy());
    expect(view.getByText("書き直しの途中")).toBeTruthy();
    expect(view.queryByText("下書き · 新しいページ")).toBeNull();
  });

  it("0 時のあとの取り直しに失敗して残り 0 のままなら、1 分後にもう一度取りにいく。閉じれば止める", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      vi.setSystemTime(Date.UTC(2026, 0, 1, 14, 59, 0));
      const fetchUsage = vi
        .fn()
        .mockResolvedValueOnce({ limit: 30, remaining: 0 })
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue({ limit: 30, remaining: 30 });
      const { view, unmount } = setup({ deps: { fetchUsage } });
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(61_500);
      expect(fetchUsage).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(59_000);
      expect(fetchUsage).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(fetchUsage).toHaveBeenCalledTimes(3);
      await waitFor(() => expect(view.queryByText("今日はここまでです(30 回)。")).toBeNull());
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("取り直しの再試行の途中で閉じたら、それ以上は取りにいかない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      vi.setSystemTime(Date.UTC(2026, 0, 1, 14, 59, 0));
      const fetchUsage = vi
        .fn()
        .mockResolvedValueOnce({ limit: 30, remaining: 0 })
        .mockRejectedValue(new Error("offline"));
      const { unmount } = setup({ deps: { fetchUsage } });
      await vi.advanceTimersByTimeAsync(61_500);
      expect(fetchUsage).toHaveBeenCalledTimes(2);
      unmount();
      await vi.advanceTimersByTimeAsync(300_000);
      expect(fetchUsage).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ページを作る間にエディタが破棄されても、リンク行は足さず、ページ一覧は取り直す", async () => {
    let finish: (page: { id: string }) => void = () => undefined;
    const createDraftPage = vi.fn(
      () => new Promise<{ id: string }>((resolve) => (finish = resolve)),
    );
    const { view, editor, invalidate } = setup({ ask: answerWithDraft, deps: { createDraftPage } });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    fireEvent.click(view.getByRole("button", { name: "ページとして作る" }));
    await waitFor(() => expect(createDraftPage).toHaveBeenCalled());
    editor.destroy();
    finish({ id: "p" });
    await view.findByText("「1日目の行程」を作り、このページからリンクしました");
    expect(view.queryByText("ページを作れませんでした。")).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["pages", "note-1"] });
  });

  it("本文が大きすぎて 413 のときは、そう伝える", async () => {
    const { view } = setup({
      ask: async () => {
        throw new AiError("tooLarge");
      },
    });
    await send(view, "x");
    expect(await view.findByText("このページは大きすぎて送れません。")).toBeTruthy();
  });
});

describe("閲覧者", () => {
  it("質問でき、下書きは「コピー」だけで、作成と挿入はできない", async () => {
    const { view, deps, editor } = setup({ ask: answerWithDraft, props: { readOnly: true } });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    expect(view.queryByRole("button", { name: "ページとして作る" })).toBeNull();
    expect(view.queryByRole("button", { name: "このページに挿入" })).toBeNull();
    expect(view.queryByRole("button", { name: "書き直す" })).toBeNull();
    expect(view.getByText("閲覧のみのため、ページの作成と挿入はできません")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(deps.copy).toHaveBeenCalled());
    const copied = vi.mocked(deps.copy as NonNullable<AiPanelDeps["copy"]>).mock.calls[0]?.[0];
    expect(copied).toBe("# 1日目の行程\n\n嵐山を歩く。[[旅行の計画]]\n- 宿は駅の近く");
    await view.findByText("コピーしました");
    expect(editorLines(editor)).toEqual(["一行目", "二行目", "三行目"]);
  });
});

describe("今日の上限", () => {
  it("あと 0 回なら、上部に警告を出し、入力を止め、今までの下書きは残す", async () => {
    const { view, container } = setup({ usage: { limit: 30, remaining: 0 } });
    expect(await view.findByText("今日はここまでです(30 回)。")).toBeTruthy();
    expect(view.getByText(/明日の 0 時\(日本時間\)から、また使えます/)).toBeTruthy();
    const box = view.getByRole<HTMLTextAreaElement>("textbox");
    expect(box.disabled).toBe(true);
    expect(box.placeholder).toBe("今日はここまでです");
    expect(view.getByText(/今日あと 0 回/)).toBeTruthy();
    expect(container.querySelector(".ai-form")?.hasAttribute("data-disabled")).toBe(true);
    for (const starter of container.querySelectorAll<HTMLButtonElement>(".starter")) {
      expect(starter.disabled).toBe(true);
    }
  });

  it("送った答えが 429 なら、回数を使い切った扱いにして、依頼は入力欄に戻す", async () => {
    const { view } = setup({
      ask: async () => {
        throw new AiError("limit");
      },
    });
    await send(view, "もう一つ");
    expect(await view.findByText("今日はここまでです(30 回)。")).toBeTruthy();
    expect(view.queryByText("もう一つ", { selector: ".ai-ask" })).toBeNull();
    await waitFor(() =>
      expect((view.getByRole("textbox") as HTMLTextAreaElement).value).toBe("もう一つ"),
    );
  });
});

describe("オフライン", () => {
  it("警告を出し、入力もきっかけも使えない", () => {
    const { view, ask } = setup({ props: { online: false } });
    expect(view.getByText("オフラインのため、AI は使えません。")).toBeTruthy();
    expect(view.getByText(/ページの編集はこの端末に保存されます/)).toBeTruthy();
    const box = view.getByRole<HTMLTextAreaElement>("textbox");
    expect(box.disabled).toBe(true);
    expect(box.placeholder).toBe("オフラインのため使えません");
    expect(view.queryByText("このページを 3 行にまとめて")).toBeNull();
    expect(view.getByText(/このノートの、読めるページだけを根拠にします$/)).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
  });

  it("オフラインのときは回数を読みに行かない", () => {
    const { deps } = setup({ props: { online: false } });
    expect(deps.fetchUsage).not.toHaveBeenCalled();
  });
});

describe("失敗", () => {
  it.each([
    ["failed", "答えを作れませんでした。", "この失敗は今日の回数に数えません"],
    ["refused", "この依頼には答えられませんでした。", "この失敗は今日の回数に数えません"],
    ["unavailable", "今は AI を使えません。", "しばらくしてから"],
  ] as const)("%s は警告と「もう一度」を出す", async (kind, title, detail) => {
    const { view, ask } = setup({
      ask: async () => {
        throw new AiError(kind);
      },
    });
    await send(view, "まとめて");
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain(title);
    expect(alert.textContent).toContain(detail);
    expect(view.getByText("まとめて", { selector: ".ai-ask" })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "もう一度" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    expect(ask.mock.calls[1]?.[0].request).toBe("まとめて");
  });

  it("通信などの予期しない失敗も failed として扱い、残りの回数を読み直す", async () => {
    const fetchUsage = vi.fn(async () => ({ limit: 30, remaining: 27 }));
    const { view } = setup({
      ask: async () => {
        throw new Error("boom");
      },
      deps: { fetchUsage },
    });
    await send(view, "x");
    expect((await view.findByRole("alert")).textContent).toContain("答えを作れませんでした。");
    await waitFor(() => expect(fetchUsage).toHaveBeenCalledTimes(2));
  });

  it("回数の読み込みに失敗しても、残りの回数を出さずに使える", async () => {
    const { view, ask } = setup({
      deps: { fetchUsage: vi.fn(async () => Promise.reject(new Error("x"))) },
    });
    await send(view, "x");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(view.queryByText(/今日あと/)).toBeNull();
  });
});

describe("後始末", () => {
  it("閉じるとき(取り外すとき)、エディタの強調を外す", async () => {
    const { view, editor, unmount } = setup({ ask: answerWithDraft });
    await send(view, "x");
    await view.findByText("下書き · 新しいページ");
    expect(editor.view.dom.querySelector(".cited")).not.toBeNull();
    unmount();
    await waitFor(() => expect(editor.view.dom.querySelector(".cited")).toBeNull());
  });
});
