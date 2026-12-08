import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import type { AiClient, AiStream } from "../services/aiClient";
import { jstDay } from "../services/aiDay";
import { DAILY_LIMIT, refund, remainingToday, reserve } from "../services/aiUsage";
import { BASE, api, me, signIn, uniqueEmail } from "./helpers";

type Params = Parameters<AiClient["stream"]>[0];
type Raw = Record<string, unknown>;

const start = (index = 0) => ({
  type: "content_block_start",
  index,
  content_block: { type: "text", text: "" },
});
const text = (value: string, index = 0) => ({
  type: "content_block_delta",
  index,
  delta: { type: "text_delta", text: value },
});
const cite = (document_index: number, from: number, to: number) => ({
  type: "content_block_delta",
  index: 0,
  delta: {
    type: "citations_delta",
    citation: {
      type: "content_block_location",
      document_index,
      start_block_index: from,
      end_block_index: to,
    },
  },
});
const stop = (index = 0) => ({ type: "content_block_stop", index });
const finish = (stop_reason: string) => ({
  type: "message_delta",
  delta: { stop_reason },
  usage: {},
});

function fakeClient(script: (params: Params) => Raw[] | (() => never)) {
  const calls: Params[] = [];
  let aborted = 0;
  const client: AiClient = {
    stream(params) {
      calls.push(params);
      const events = script(params);
      const stream: AiStream = {
        abort: () => void (aborted += 1),
        async *[Symbol.asyncIterator]() {
          if (typeof events === "function") events();
          else yield* events as never[];
        },
      };
      return stream;
    },
  };
  return { client, calls, aborted: () => aborted };
}

async function account(label: string) {
  const email = uniqueEmail(label);
  const cookie = await signIn(email);
  const { user, defaultNoteId } = await me(cookie);
  return { email, cookie, id: user.id, noteId: defaultNoteId };
}

async function createPage(cookie: string, noteId: string, title: string, content = "") {
  const res = await api(`/api/notes/${noteId}/pages`, cookie, { method: "POST", body: { title } });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  if (content) {
    await env.DB.prepare("UPDATE pages SET content_text = ? WHERE id = ?").bind(content, id).run();
  }
  return id;
}

async function link(sourceId: string, noteId: string, title: string) {
  await env.DB.prepare(
    "INSERT INTO page_links (source_page_id, note_id, target_key, target_title) VALUES (?, ?, ?, ?)",
  )
    .bind(sourceId, noteId, title.toLowerCase(), title)
    .run();
}

function ask(
  cookie: string | null,
  pageId: string,
  body: unknown,
  options: { client?: AiClient; key?: string | null; signal?: AbortSignal } = {},
) {
  const bindings = {
    ...env,
    ANTHROPIC_API_KEY: options.key === null ? undefined : (options.key ?? "sk-test"),
  };
  const app = createApp(options.client ? { createAiClient: () => options.client as AiClient } : {});
  return app.fetch(
    new Request(`${BASE}/api/pages/${pageId}/ai`, {
      method: "POST",
      headers: {
        origin: BASE,
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: options.signal,
    }),
    bindings,
  );
}

function askStreaming(
  cookie: string,
  pageId: string,
  body: ReadableStream<Uint8Array>,
  client: AiClient,
) {
  const app = createApp({ createAiClient: () => client });
  return app.fetch(
    new Request(`${BASE}/api/pages/${pageId}/ai`, {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", cookie },
      body,
      duplex: "half",
    } as RequestInit),
    { ...env, ANTHROPIC_API_KEY: "sk-test" },
  );
}

interface Sse {
  event: string;
  data: Record<string, unknown>;
}
const parseSse = (raw: string): Sse[] =>
  raw
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n");
      return {
        event: (lines[0] ?? "").replace("event: ", ""),
        data: JSON.parse((lines[1] ?? "").replace("data: ", "")),
      };
    });

const usage = async (cookie: string) =>
  (await (await api("/api/ai/usage", cookie)).json()) as { limit: number; remaining: number };

const happy = [start(), text("答え"), cite(0, 0, 1), stop(), finish("end_turn")] as never as Raw[];

describe("POST /api/pages/:id/ai の入口", () => {
  it("読めないページと存在しないページは 404", async () => {
    const owner = await account("ai-owner");
    const stranger = await account("ai-stranger");
    const pageId = await createPage(owner.cookie, owner.noteId, "秘密");
    const { client, calls } = fakeClient(() => happy);
    const body = { request: "要約して", lines: ["a"] };
    expect((await ask(stranger.cookie, pageId, body, { client })).status).toBe(404);
    expect((await ask(owner.cookie, crypto.randomUUID(), body, { client })).status).toBe(404);
    expect(calls).toHaveLength(0);
    expect((await usage(stranger.cookie)).remaining).toBe(30);
  });

  it("未ログインは 401", async () => {
    const owner = await account("ai-anon");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    expect((await ask(null, pageId, { request: "x", lines: [] })).status).toBe(401);
  });

  it.each([
    ["空の依頼", { request: "", lines: [] }],
    ["空白だけの依頼", { request: " \n ", lines: [] }],
    ["長すぎる依頼", { request: "あ".repeat(2001), lines: [] }],
    ["依頼が文字列でない", { request: 1, lines: [] }],
    ["lines が無い", { request: "x" }],
    ["lines が配列でない", { request: "x", lines: "a" }],
    ["lines に文字列以外が混ざる", { request: "x", lines: ["a", 1] }],
    ["JSON でない本文", "not json"],
    ["null", "null"],
  ])("%s は 400 で数えない", async (_name, body) => {
    const owner = await account("ai-400");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    expect((await ask(owner.cookie, pageId, body, { client })).status).toBe(400);
    expect(calls).toHaveLength(0);
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("本文が 256 KiB を超えると、回数を使う前に 413。Content-Length に頼らず読んだ量で決める", async () => {
    const owner = await account("ai-413");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    const big = { request: "x", lines: ["あ".repeat(100_000)] };
    expect((await ask(owner.cookie, pageId, big, { client })).status).toBe(413);

    const chunk = new TextEncoder().encode(" ".repeat(64 * 1024));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 5; i += 1) controller.enqueue(chunk);
        controller.close();
      },
    });
    const res = await askStreaming(owner.cookie, pageId, stream, client);
    expect(res.status).toBe(413);
    expect(calls).toHaveLength(0);
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("日本語で 20,000 文字のページと 2,000 文字の依頼は、上限に収まって通る", async () => {
    const owner = await account("ai-big-ok");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client } = fakeClient(() => happy);
    const lines = Array.from({ length: 200 }, () => "あ".repeat(100));
    const res = await ask(owner.cookie, pageId, { request: "い".repeat(2000), lines }, { client });
    expect(res.status).toBe(200);
    await res.text();
  });

  it("予算いっぱいの日本語の本文と、最大の前のターンを同時に送っても 413 にならない", async () => {
    const owner = await account("ai-max");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    const lines = Array.from({ length: 200 }, () => "あ".repeat(100));
    const previous = { request: "い".repeat(2000), answer: "う".repeat(8000) };
    const res = await ask(
      owner.cookie,
      pageId,
      { request: "え".repeat(2000), lines, previous },
      { client },
    );
    expect(res.status).toBe(200);
    await res.text();
    expect(calls).toHaveLength(1);
  });
});

describe("POST /api/pages/:id/ai の前のターン", () => {
  it.each([
    ["前の依頼が空", { request: " ", answer: "a" }],
    ["前の答えが空", { request: "a", answer: "" }],
    ["前の依頼が長すぎる", { request: "あ".repeat(2001), answer: "a" }],
    ["前の答えが長すぎる", { request: "a", answer: "あ".repeat(8001) }],
    ["前のターンが文字列", "x"],
    ["前の依頼が文字列でない", { request: 1, answer: "a" }],
  ])("%s は 400 で数えない", async (_name, previous) => {
    const owner = await account("ai-prev-400");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    const res = await ask(
      owner.cookie,
      pageId,
      { request: "x", lines: ["a"], previous },
      { client },
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("前のターンは、前の依頼と答えとして先に渡し、文書は最後の依頼にだけ付ける", async () => {
    const owner = await account("ai-prev");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    const previous = { request: "前の依頼", answer: "あ".repeat(8000) };
    const res = await ask(
      owner.cookie,
      pageId,
      { request: "続き", lines: ["a"], previous },
      { client },
    );
    await res.text();
    const messages = calls[0]?.messages ?? [];
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(messages[0]?.content).toBe("前の依頼");
    expect(messages[1]?.content).toBe(previous.answer);
  });

  it("2,000 文字ちょうどの依頼は通り、前後の空白は除いて渡す", async () => {
    const owner = await account("ai-2000");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    const request = "あ".repeat(2000);
    const res = await ask(
      owner.cookie,
      pageId,
      { request: ` ${request}\n`, lines: ["a"] },
      { client },
    );
    expect(res.status).toBe(200);
    await res.text();
    const content = calls[0]?.messages[0]?.content as { type: string; text?: string }[];
    expect(content.at(-1)).toEqual({ type: "text", text: request });
  });

  it("キー未設定は 503 ai_unavailable で数えない", async () => {
    const owner = await account("ai-503");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client, calls } = fakeClient(() => happy);
    for (const key of [null, ""]) {
      const res = await ask(owner.cookie, pageId, { request: "x", lines: ["a"] }, { client, key });
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "ai_unavailable" });
    }
    expect(calls).toHaveLength(0);
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("上限(30 回)に達したら 429 で、モデルを呼ばない", async () => {
    const owner = await account("ai-429");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    await env.DB.prepare("INSERT INTO ai_usage (user_id, day, count) VALUES (?, ?, 30)")
      .bind(owner.id, jstDay(Date.now()))
      .run();
    const { client, calls } = fakeClient(() => happy);
    const res = await ask(owner.cookie, pageId, { request: "x", lines: ["a"] }, { client });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "limit", remaining: 0 });
    expect(calls).toHaveLength(0);
    expect(await usage(owner.cookie)).toEqual({ limit: 30, remaining: 0 });
  });
});

describe("POST /api/pages/:id/ai の根拠と返事", () => {
  it("text → cite → mark → done の順に流し、1 回分を数える", async () => {
    const owner = await account("ai-sse");
    const pageId = await createPage(owner.cookie, owner.noteId, "今のページ");
    const { client } = fakeClient(() => happy);
    const res = await ask(
      owner.cookie,
      pageId,
      { request: "要約して", lines: ["", "本文"] },
      { client },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(parseSse(await res.text())).toEqual([
      { event: "text", data: { text: "答え" } },
      { event: "cite", data: { n: 1, pageId, title: "今のページ", from: 1, to: 2 } },
      { event: "mark", data: { ns: [1] } },
      { event: "done", data: { remaining: 29 } },
    ]);
    expect(await usage(owner.cookie)).toEqual({ limit: 30, remaining: 29 });
  });

  it("done の残りは、予約のときの数ではなく、終わりに読み直した数", async () => {
    const owner = await account("ai-remaining");
    const pageId = await createPage(owner.cookie, owner.noteId, "今のページ");
    const { client } = fakeClient(() => {
      void reserve(env.DB, owner.id, Date.now());
      return happy;
    });
    const res = await ask(owner.cookie, pageId, { request: "x", lines: ["本文"] }, { client });
    const events = parseSse(await res.text());
    expect(events.at(-1)).toEqual({ event: "done", data: { remaining: 28 } });
  });

  it("文書 0 は今のページの行、続いて出ているリンク先、バックリンクの順(最大 5 ページ)", async () => {
    const owner = await account("ai-docs");
    const current = await createPage(owner.cookie, owner.noteId, "Current", "本文は使わない");
    await createPage(owner.cookie, owner.noteId, "Target", "target 1\n\ntarget 2");
    const other = await createPage(owner.cookie, owner.noteId, "Other", "other");
    await link(current, owner.noteId, "Target");
    await link(other, owner.noteId, "Target");
    const backlinks = [];
    for (let i = 1; i <= 6; i += 1) {
      const id = await createPage(owner.cookie, owner.noteId, `Back${i}`, `back ${i}`);
      await link(id, owner.noteId, "Current");
      backlinks.push(id);
    }
    const { client, calls } = fakeClient(() => happy);
    await (
      await ask(owner.cookie, current, { request: "x", lines: ["now 1", "now 2"] }, { client })
    ).text();

    const content = calls[0]?.messages[0]?.content as {
      type: string;
      title?: string;
      source?: { content: { text: string }[] };
    }[];
    const documents = content.filter((block) => block.type === "document");
    expect(documents[0]?.title).toBe("Current");
    expect(documents[0]?.source?.content.map((b) => b.text)).toEqual(["now 1", "now 2"]);
    expect(documents[1]?.title).toBe("Target");
    expect(documents[1]?.source?.content.map((b) => b.text)).toEqual(["target 1", "target 2"]);
    expect(documents).toHaveLength(6);
    expect(documents.slice(2).every((d) => /^Back\d$/.test(d.title ?? ""))).toBe(true);
    expect(documents.map((d) => d.title)).not.toContain("Other");
  });

  it("ほかのページから参照されない出リンク先も、根拠に入る", async () => {
    const owner = await account("ai-solo");
    const current = await createPage(owner.cookie, owner.noteId, "Current");
    await createPage(owner.cookie, owner.noteId, "Solo", "solo 1");
    await link(current, owner.noteId, "Solo");
    const { client, calls } = fakeClient(() => happy);
    await (await ask(owner.cookie, current, { request: "x", lines: ["now"] }, { client })).text();
    const content = calls[0]?.messages[0]?.content as { type: string; title?: string }[];
    expect(content.filter((b) => b.type === "document").map((d) => d.title)).toEqual([
      "Current",
      "Solo",
    ]);
  });

  it("根拠は合計およそ 20,000 文字まで。今のページを優先し、つながるページは行の境目で切る", async () => {
    const owner = await account("ai-budget");
    const current = await createPage(owner.cookie, owner.noteId, "Current");
    const line = "あ".repeat(1000);
    const big = await createPage(
      owner.cookie,
      owner.noteId,
      "Big",
      Array.from({ length: 30 }, () => line).join("\n"),
    );
    await link(big, owner.noteId, "Current");
    const { client, calls } = fakeClient(() => happy);
    const lines = Array.from({ length: 8 }, () => line);
    await (await ask(owner.cookie, current, { request: "x", lines }, { client })).text();

    type Block = { type: string; source?: { content: { text: string }[] } };
    const content = (calls[0]?.messages[0]?.content ?? []) as Block[];
    const documents = content.filter((block) => block.type === "document");
    const sizes = documents.map((d) =>
      (d.source?.content ?? []).reduce((n, b) => n + b.text.length, 0),
    );
    expect(sizes).toEqual([8000, 12000]);
  });
});

describe("POST /api/pages/:id/ai の失敗と中断", () => {
  it("閲覧者も質問でき、自分の回数を使う", async () => {
    const owner = await account("ai-vo");
    const viewer = await account("ai-viewer");
    const added = await api(`/api/notes/${owner.noteId}/members`, owner.cookie, {
      method: "POST",
      body: { email: viewer.email, role: "viewer" },
    });
    expect(added.status).toBe(204);
    const pageId = await createPage(owner.cookie, owner.noteId, "共有");
    const { client } = fakeClient(() => happy);
    const res = await ask(viewer.cookie, pageId, { request: "x", lines: ["a"] }, { client });
    expect(res.status).toBe(200);
    await res.text();
    expect((await usage(viewer.cookie)).remaining).toBe(29);
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("API が失敗したら error failed を送り、回数を戻す。内容は本文に出さない", async () => {
    const owner = await account("ai-fail");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client } = fakeClient(() => () => {
      throw new Error("401 invalid x-api-key sk-test-secret");
    });
    const res = await ask(owner.cookie, pageId, { request: "x", lines: ["a"] }, { client });
    const raw = await res.text();
    expect(parseSse(raw)).toEqual([{ event: "error", data: { code: "failed" } }]);
    expect(raw).not.toContain("sk-test-secret");
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("拒否(refusal)は error refused で、回数を戻す", async () => {
    const owner = await account("ai-refuse");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    const { client } = fakeClient(
      () => [start(), text("一部"), stop(), finish("refusal")] as never as Raw[],
    );
    const res = await ask(owner.cookie, pageId, { request: "x", lines: ["a"] }, { client });
    expect(parseSse(await res.text())).toEqual([
      { event: "text", data: { text: "一部" } },
      { event: "error", data: { code: "refused" } },
    ]);
    expect((await usage(owner.cookie)).remaining).toBe(30);
  });

  it("利用者が止めたら SDK のストリームを abort し、回数は戻さない", async () => {
    const owner = await account("ai-abort");
    const pageId = await createPage(owner.cookie, owner.noteId, "p");
    let release: () => void = () => {};
    const calls: Params[] = [];
    let aborted = 0;
    const client: AiClient = {
      stream(params) {
        calls.push(params);
        const gate = new Promise<void>((resolve) => (release = resolve));
        return {
          abort: () => {
            aborted += 1;
            release();
          },
          async *[Symbol.asyncIterator]() {
            yield start() as never;
            yield text("途中") as never;
            await gate;
            throw new Error("aborted");
          },
        };
      },
    };
    const controller = new AbortController();
    const res = await ask(
      owner.cookie,
      pageId,
      { request: "x", lines: ["a"] },
      { client, signal: controller.signal },
    );
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain("途中");
    controller.abort();
    await reader.cancel().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(aborted).toBeGreaterThanOrEqual(1);
    expect((await usage(owner.cookie)).remaining).toBe(29);
  });
});

describe("ai usage", () => {
  async function user(label: string) {
    return (await account(label)).id;
  }

  it("同時に 40 件予約しても 30 を超えない", async () => {
    const id = await user("ai-race");
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 40 }, () => reserve(env.DB, id, now)));
    expect(results.filter((r) => r !== null)).toHaveLength(DAILY_LIMIT);
    expect(await remainingToday(env.DB, id, now)).toBe(0);
    const counts = results
      .filter((r) => r !== null)
      .map((r) => r?.count)
      .sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(counts).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  it("日本時間 0:00 で日が替わり、回数は日ごとに数える", async () => {
    const id = await user("ai-day");
    const before = Date.parse("2026-03-10T14:59:59Z");
    const after = Date.parse("2026-03-10T15:00:00Z");
    expect(await reserve(env.DB, id, before)).toEqual({ day: "2026-03-10", count: 1 });
    expect(await reserve(env.DB, id, before)).toEqual({ day: "2026-03-10", count: 2 });
    expect(await reserve(env.DB, id, after)).toEqual({ day: "2026-03-11", count: 1 });
    expect(await remainingToday(env.DB, id, before)).toBe(28);
    expect(await remainingToday(env.DB, id, after)).toBe(29);
  });

  it("払い戻しは予約した日から戻し、0 未満にしない", async () => {
    const id = await user("ai-refund");
    const now = Date.parse("2026-03-10T14:59:59Z");
    const reservation = await reserve(env.DB, id, now);
    await refund(env.DB, id, reservation?.day ?? "");
    expect(await remainingToday(env.DB, id, now)).toBe(30);
    await refund(env.DB, id, "2026-03-10");
    await refund(env.DB, id, "2099-01-01");
    const row = await env.DB.prepare("SELECT count FROM ai_usage WHERE user_id = ?")
      .bind(id)
      .first<{ count: number }>();
    expect(row?.count).toBe(0);
  });

  it("利用者を消すと行も消える", async () => {
    const id = await user("ai-cascade");
    await reserve(env.DB, id, Date.now());
    await env.DB.prepare("DELETE FROM user WHERE id = ?").bind(id).run();
    const row = await env.DB.prepare("SELECT count FROM ai_usage WHERE user_id = ?")
      .bind(id)
      .first();
    expect(row).toBeNull();
  });
});
