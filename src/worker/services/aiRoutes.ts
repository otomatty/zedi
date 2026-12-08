import { Hono, type Context } from "hono";
import { connectedPageIds } from "../../shared/connectedPages";
import type { Env } from "../env";
import { getPageAccess } from "./access";
import { createAnthropicClient, type AiClientFactory } from "./aiClient";
import { buildParams, type PreviousTurn } from "./aiPrompt";
import { fitSources, toBlocks, type SourceDoc } from "./aiSources";
import { translateStream, type AiEvent } from "./aiStream";
import { DAILY_LIMIT, refund, remainingToday, reserve } from "./aiUsage";
import { readBodyWithin } from "./images";
import { getConnections, newCost } from "./pages";

type AiEnv = { Bindings: Env; Variables: { user: { id: string } } };

const REQUEST_MAX = 2_000;
const ANSWER_MAX = 8_000;
// 今のページ 20,000 文字と依頼 2,000 文字、前のターンが日本語でも収まる余裕を見た値。
const BODY_MAX_BYTES = 256 * 1024;

interface AskBody {
  request: string;
  lines: string[];
  previous?: PreviousTurn;
}

function parsePrevious(value: unknown): PreviousTurn | null {
  if (typeof value !== "object" || value === null) return null;
  const { request, answer } = value as Record<string, unknown>;
  if (typeof request !== "string" || typeof answer !== "string") return null;
  const trimmed = request.trim();
  if (trimmed === "" || trimmed.length > REQUEST_MAX) return null;
  if (answer.trim() === "" || answer.length > ANSWER_MAX) return null;
  return { request: trimmed, answer };
}

function parseBody(body: unknown): AskBody | null {
  if (typeof body !== "object" || body === null) return null;
  const { request, lines, previous } = body as Record<string, unknown>;
  if (typeof request !== "string") return null;
  const trimmed = request.trim();
  if (trimmed.length < 1 || trimmed.length > REQUEST_MAX) return null;
  if (!Array.isArray(lines) || !lines.every((line) => typeof line === "string")) return null;
  if (previous === undefined) return { request: trimmed, lines: lines as string[] };
  const parsed = parsePrevious(previous);
  return parsed ? { request: trimmed, lines: lines as string[], previous: parsed } : null;
}

async function readJson(request: Request): Promise<{ value: unknown } | "too_large"> {
  const bytes = await readBodyWithin(request.body, BODY_MAX_BYTES);
  if (bytes === null) return "too_large";
  try {
    return { value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { value: null };
  }
}

/** 出ているリンク先、バックリンクの順。同じノートのページなので、今のページを読める人は読める。 */
async function loadConnectedPages(
  db: D1Database,
  pageId: string,
  noteId: string,
): Promise<SourceDoc[]> {
  const connections = await getConnections(db, pageId, noteId, newCost());
  const unique = connectedPageIds(connections, pageId);
  if (unique.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT id, title, content_text AS text FROM pages
       WHERE note_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
    )
    .bind(noteId, JSON.stringify(unique))
    .all<{ id: string; title: string; text: string }>();
  const byId = new Map(results.map((row) => [row.id, row]));
  return unique.flatMap((id) => {
    const row = byId.get(id);
    return row ? [{ pageId: row.id, title: row.title, ...toBlocks(row.text.split(/\r?\n/)) }] : [];
  });
}

const encoder = new TextEncoder();
const encode = ({ event, data }: AiEvent) =>
  encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

export function aiRoutes(createClient: AiClientFactory = createAnthropicClient): Hono<AiEnv> {
  const routes = new Hono<AiEnv>();

  routes.get("/ai/usage", async (c) => {
    const remaining = await remainingToday(c.env.DB, c.get("user").id, Date.now());
    return c.json({ limit: DAILY_LIMIT, remaining });
  });

  routes.post("/pages/:id/ai", async (c: Context<AiEnv>) => {
    const userId = c.get("user").id;
    const page = await getPageAccess(c.env.DB, userId, c.req.param("id") ?? "", newCost());
    if (!page) return c.notFound();
    // 回数を使う前に、読んだバイト数で上限をかける。
    const json = await readJson(c.req.raw);
    if (json === "too_large") return c.json({ error: "too_large" }, 413);
    const body = parseBody(json.value);
    if (!body) return c.json({ error: "invalid request" }, 400);
    const apiKey = c.env.ANTHROPIC_API_KEY;
    if (!apiKey) return c.json({ error: "ai_unavailable" }, 503);

    const reservation = await reserve(c.env.DB, userId, Date.now());
    if (!reservation) return c.json({ error: "limit", remaining: 0 }, 429);
    const { day, count } = reservation;

    let docs: SourceDoc[];
    try {
      const connected = await loadConnectedPages(c.env.DB, page.id, page.noteId);
      docs = fitSources({ pageId: page.id, title: page.title, ...toBlocks(body.lines) }, connected);
    } catch (error) {
      await refund(c.env.DB, userId, day);
      throw error;
    }

    const stream = createClient(apiKey).stream(buildParams(docs, body.request, body.previous));
    const signal = c.req.raw.signal;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      stream.abort();
    };
    signal.addEventListener("abort", cancel, { once: true });

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: AiEvent) => {
          if (!cancelled) controller.enqueue(encode(event));
        };
        let failure: "failed" | "refused" | null = null;
        try {
          const { refused } = await translateStream(stream, docs, send);
          if (refused) failure = "refused";
        } catch (error) {
          // 止められたものは数える。キーなどを含みうるため、内容は出さず種類だけ残す。
          if (!cancelled) {
            failure = "failed";
            console.error("ai stream failed", error instanceof Error ? error.name : "unknown");
          }
        }
        if (failure) {
          await refund(c.env.DB, userId, day).catch(() => undefined);
          send({ event: "error", data: { code: failure } });
        } else {
          // 並行する別の問い合わせも数えるため、予約のときの数ではなく今の残りを読む。
          const remaining = await remainingToday(c.env.DB, userId, Date.now()).catch(
            () => DAILY_LIMIT - count,
          );
          send({ event: "done", data: { remaining } });
        }
        signal.removeEventListener("abort", cancel);
        if (!cancelled) controller.close();
      },
      cancel,
    });
    return new Response(readable, {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" },
    });
  });

  return routes;
}
