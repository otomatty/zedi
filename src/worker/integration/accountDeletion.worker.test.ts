import {
  SELF,
  createExecutionContext,
  createScheduledController,
  env,
  runInDurableObject,
  waitOnExecutionContext,
} from "cloudflare:test";
import { getServerByName } from "partyserver";
import { describe, expect, it } from "vitest";
import worker from "../index";
import type { PageRoom } from "../pageRoom";
import { BASE, api, me, signIn, signInFirstFactor, cookieHeader, uniqueEmail } from "./helpers";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function account(label: string) {
  const email = uniqueEmail(label);
  const cookie = await signIn(email);
  const { user, defaultNoteId } = await me(cookie);
  return { email, cookie, id: user.id, noteId: defaultNoteId };
}
type Account = Awaited<ReturnType<typeof account>>;

async function createNote(owner: Account, title: string) {
  const res = await api("/api/notes", owner.cookie, { method: "POST", body: { title, color: 2 } });
  return ((await res.json()) as { id: string }).id;
}

async function createPage(owner: Account, noteId: string, title: string) {
  const res = await api(`/api/notes/${noteId}/pages`, owner.cookie, {
    method: "POST",
    body: { title },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function addMember(owner: Account, noteId: string, member: Account, role: string) {
  const res = await api(`/api/notes/${noteId}/members`, owner.cookie, {
    method: "POST",
    body: { email: member.email, role },
  });
  expect(res.status).toBe(204);
}

async function upload(noteId: string, cookie: string) {
  const res = await SELF.fetch(`${BASE}/api/notes/${noteId}/images`, {
    method: "POST",
    headers: { origin: BASE, cookie, "content-type": "image/png" },
    body: PNG,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const remove = (who: Account, email = who.email, cookie: string | null = who.cookie) =>
  api("/api/account", cookie, { method: "DELETE", body: { email } });

async function count(sql: string, ...binds: unknown[]): Promise<number> {
  const row = await env.DB.prepare(sql)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

async function ageSecondFactor(cookie: string, minutes: number) {
  const raw = /better-auth\.session_token=([^;]+)/.exec(cookie)?.[1] ?? "";
  const token = decodeURIComponent(raw).split(".")[0];
  await env.DB.prepare("UPDATE session SET second_factor_at = ?1 WHERE token = ?2")
    .bind(Date.now() - minutes * 60_000, token)
    .run();
}

async function runScheduled(target: Cloudflare.Env = env) {
  const ctx = createExecutionContext();
  await worker.scheduled?.(createScheduledController(), target, ctx);
  await waitOnExecutionContext(ctx);
}

describe("GET /api/account/deletion-summary", () => {
  it("lists what the account owns, which notes are shared and how many it only belongs to", async () => {
    const me1 = await account("sum-me");
    const friend = await account("sum-friend");
    const shared = await createNote(me1, "共有ノート");
    const linked = await createNote(me1, "リンク公開");
    await createNote(me1, "自分だけ");
    await createPage(me1, shared, "a");
    await createPage(me1, shared, "b");
    await addMember(me1, shared, friend, "viewer");
    const patched = await api(`/api/notes/${linked}`, me1.cookie, {
      method: "PATCH",
      body: { visibility: "unlisted" },
    });
    expect(patched.status).toBe(204);
    const theirs = await createNote(friend, "相手のノート");
    await addMember(friend, theirs, me1, "editor");

    const res = await api("/api/account/deletion-summary", me1.cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      email: string;
      owned: { notes: number; pages: number };
      shared: { id: string; title: string; color: number | null; members: number; link: boolean }[];
      memberOf: number;
    };
    expect(body.email).toBe(me1.email);
    expect(body.owned).toEqual({ notes: 4, pages: 2 });
    expect(body.memberOf).toBe(1);
    expect(body.shared).toHaveLength(2);
    expect(body.shared.find((n) => n.id === shared)).toEqual({
      id: shared,
      title: "共有ノート",
      color: 2,
      members: 1,
      link: false,
    });
    expect(body.shared.find((n) => n.id === linked)).toMatchObject({ members: 0, link: true });
  });

  it("answers 401 without a session", async () => {
    expect((await api("/api/account/deletion-summary", null)).status).toBe(401);
  });
});

describe("DELETE /api/account: the guards", () => {
  it("answers 401 without a session", async () => {
    expect(
      (await api("/api/account", null, { method: "DELETE", body: { email: "a@b.c" } })).status,
    ).toBe(401);
  });

  it("answers 403 second_factor_required for a session that passed only Google", async () => {
    const email = uniqueEmail("del-pending");
    await signIn(email);
    const pending = cookieHeader(await signInFirstFactor(email));
    const res = await api("/api/account", pending, { method: "DELETE", body: { email } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "second_factor_required" });
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE email = ?", email)).toBe(1);
  });

  it("needs a second step within the last five minutes", async () => {
    const user = await account("del-stale");
    await ageSecondFactor(user.cookie, 6);
    const res = await remove(user);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "reverification_required" });
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = ?", user.id)).toBe(1);
  });

  it("checks the five minutes after the body is read, so a slow body cannot outlive them", async () => {
    const user = await account("del-slow-body");
    const encoded = new TextEncoder().encode(JSON.stringify({ email: user.email }));
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        await gate;
        controller.enqueue(encoded);
        controller.close();
      },
    });
    const pending = SELF.fetch(`${BASE}/api/account`, {
      method: "DELETE",
      headers: { origin: BASE, cookie: user.cookie, "content-type": "application/json" },
      body,
      duplex: "half",
    } as RequestInit);
    // 本文の到着を待つ間に 5 分が過ぎる。
    await new Promise((resolve) => setTimeout(resolve, 50));
    await ageSecondFactor(user.cookie, 6);
    release();
    const res = await pending;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "reverification_required" });
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = ?", user.id)).toBe(1);
  });

  it("answers 400 email_mismatch and deletes nothing", async () => {
    const user = await account("del-mismatch");
    for (const body of [{ email: "someone@else.test" }, {}, { email: 5 }]) {
      const res = await api("/api/account", user.cookie, { method: "DELETE", body });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "email_mismatch" });
    }
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = ?", user.id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM notes WHERE owner_id = ?", user.id)).toBe(1);
  });
});

describe("DELETE /api/account", () => {
  it("accepts the address ignoring case and surrounding spaces", async () => {
    const user = await account("Del-Case");
    const res = await remove(user, `  ${user.email.toUpperCase()} `);
    expect(res.status).toBe(204);
    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = ?", user.id)).toBe(0);
  });

  it("removes only the account's own data", async () => {
    const gone = await account("del-gone");
    const keep = await account("del-keep");
    const goneNote = await createNote(gone, "消えるノート");
    const gonePage = await createPage(gone, goneNote, "消えるページ");
    const keepNote = await createNote(keep, "残るノート");
    const keepPage = await createPage(keep, keepNote, "残るページ");
    await addMember(gone, goneNote, keep, "editor");
    await addMember(keep, keepNote, gone, "editor");
    await env.DB.prepare("INSERT INTO ai_usage (user_id, day, count) VALUES (?, '2026-01-01', 1)")
      .bind(gone.id)
      .run();

    const res = await remove(gone);
    expect(res.status).toBe(204);

    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = ?", gone.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM notes WHERE owner_id = ?", gone.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM pages WHERE id = ?", gonePage)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM note_members WHERE user_id = ?", gone.id)).toBe(
      0,
    );
    expect(await count("SELECT COUNT(*) AS n FROM note_members WHERE note_id = ?", goneNote)).toBe(
      0,
    );
    expect(await count("SELECT COUNT(*) AS n FROM totp_factors WHERE user_id = ?", gone.id)).toBe(
      0,
    );
    expect(await count("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?", gone.id)).toBe(
      0,
    );
    expect(await count("SELECT COUNT(*) AS n FROM session WHERE user_id = ?", gone.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM account WHERE user_id = ?", gone.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ?", gone.id)).toBe(0);

    expect(await count("SELECT COUNT(*) AS n FROM user WHERE id = ?", keep.id)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM pages WHERE id = ?", keepPage)).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM note_members WHERE note_id = ?", keepNote)).toBe(
      0,
    );
    expect((await api(`/api/notes/${keepNote}`, keep.cookie)).status).toBe(200);
  });

  it("keeps images uploaded into other people's notes, handing them to the note's owner", async () => {
    const gone = await account("del-img-gone");
    const keep = await account("del-img-keep");
    const keepNote = await createNote(keep, "相手のノート");
    await addMember(keep, keepNote, gone, "editor");
    const image = await upload(keepNote, gone.cookie);
    const own = await upload(gone.noteId, gone.cookie);

    expect((await remove(gone)).status).toBe(204);

    const row = await env.DB.prepare("SELECT uploaded_by AS by FROM images WHERE id = ?")
      .bind(image)
      .first<{ by: string }>();
    expect(row?.by).toBe(keep.id);
    expect(await count("SELECT COUNT(*) AS n FROM images WHERE id = ?", own)).toBe(0);
    const served = await api(`/api/images/${image}`, keep.cookie);
    expect(served.status).toBe(200);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM purge_queue WHERE kind = 'image' AND target = ?",
        image,
      ),
    ).toBe(0);
  });

  it("queues the pages and images of the notes it owned, whoever uploaded the images", async () => {
    const gone = await account("del-queue-gone");
    const other = await account("del-queue-other");
    const note = await createNote(gone, "キュー");
    const page = await createPage(gone, note, "p");
    await addMember(gone, note, other, "editor");
    const mine = await upload(note, gone.cookie);
    const theirs = await upload(note, other.cookie);
    const otherPage = await createPage(other, other.noteId, "他人のページ");

    expect((await remove(gone)).status).toBe(204);

    const queued = (
      await env.DB.prepare(
        "SELECT kind, target FROM purge_queue WHERE target IN (?1, ?2, ?3, ?4) ORDER BY kind, target",
      )
        .bind(page, mine, theirs, otherPage)
        .all<{ kind: string; target: string }>()
    ).results;
    expect(queued).toEqual(
      [
        { kind: "image", target: mine },
        { kind: "image", target: theirs },
        { kind: "room", target: page },
      ].sort((a, b) => a.kind.localeCompare(b.kind) || a.target.localeCompare(b.target)),
    );
    expect(await count("SELECT COUNT(*) AS n FROM deleted_page_ids WHERE id = ?", page)).toBe(1);
  });

  it("drops the deleted pages from full-text search", async () => {
    const gone = await account("del-fts");
    const word = `zzfts${Date.now()}`;
    const page = await createPage(gone, gone.noteId, "検索");
    await env.DB.prepare("UPDATE pages SET content_text = ? WHERE id = ?").bind(word, page).run();
    expect(await count("SELECT COUNT(*) AS n FROM pages_fts WHERE pages_fts MATCH ?", word)).toBe(
      1,
    );

    expect((await remove(gone)).status).toBe(204);

    expect(await count("SELECT COUNT(*) AS n FROM pages_fts WHERE pages_fts MATCH ?", word)).toBe(
      0,
    );
  });

  it("ends the session on this device: the cookie is cleared and the session is gone", async () => {
    const user = await account("del-cookie");
    const res = await remove(user);
    expect(res.status).toBe(204);
    const cleared = res.headers.getSetCookie().map((header) => header.split(";")[0] ?? "");
    expect(cleared.some((pair) => /session_token=$/.test(pair))).toBe(true);
    expect(cleared.some((pair) => /session_data=$/.test(pair))).toBe(true);
    // 5 分の Cookie キャッシュ(session_data)は他の端末では効き続ける(#1176)。行が無いことは、キャッシュを除いて確かめる。
    const tokenOnly = user.cookie
      .split("; ")
      .filter((pair) => !pair.includes("session_data"))
      .join("; ");
    expect((await api("/api/notes", tokenOnly)).status).toBe(401);
    expect((await api("/api/me", tokenOnly)).status).toBe(401);
    expect((await api("/api/account/deletion-summary", user.cookie)).status).toBe(401);
  });
});

describe("the purge job (scheduled)", () => {
  async function room(pageId: string) {
    return getServerByName(env.PageRoom as DurableObjectNamespace<PageRoom>, pageId);
  }

  it("clears room storage and R2 objects and empties the queue", async () => {
    const gone = await account("purge-ok");
    const page = await createPage(gone, gone.noteId, "p");
    const image = await upload(gone.noteId, gone.cookie);
    const stub = await room(page);
    await runInDurableObject(stub, (_room, state) => state.storage.put("marker", "x"));
    expect(await env.IMAGES.get(`images/${image}`)).not.toBeNull();

    expect((await remove(gone)).status).toBe(204);
    await runScheduled();

    expect(
      await runInDurableObject(stub, (_room, state) => state.storage.get("marker")),
    ).toBeUndefined();
    expect(await env.IMAGES.get(`images/${image}`)).toBeNull();
    expect(
      await count("SELECT COUNT(*) AS n FROM purge_queue WHERE target IN (?1, ?2)", page, image),
    ).toBe(0);
  });

  it("keeps a failed row with one more attempt and retries it next time", async () => {
    const gone = await account("purge-fail");
    const image = await upload(gone.noteId, gone.cookie);
    expect((await remove(gone)).status).toBe(204);

    const failing = {
      ...env,
      IMAGES: {
        delete: async () => {
          throw new Error("r2 down");
        },
      },
    } as unknown as Cloudflare.Env;
    await expect(runScheduled(failing)).rejects.toThrow();
    const row = await env.DB.prepare("SELECT attempts FROM purge_queue WHERE target = ?")
      .bind(image)
      .first<{ attempts: number }>();
    expect(row?.attempts).toBe(1);
    expect(await env.IMAGES.get(`images/${image}`)).not.toBeNull();

    await runScheduled();
    expect(await count("SELECT COUNT(*) AS n FROM purge_queue WHERE target = ?", image)).toBe(0);
    expect(await env.IMAGES.get(`images/${image}`)).toBeNull();
  });

  it("keeps going when recording a failure fails, then reports it", async () => {
    await env.DB.prepare("DELETE FROM purge_queue").run();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO purge_queue (kind, target, created_at) VALUES ('image', 'rec-1', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO purge_queue (kind, target, created_at) VALUES ('image', 'rec-2', 2)",
      ),
    ]);
    const realDb = env.DB;
    const flakyDb = new Proxy(realDb, {
      get(target, prop) {
        if (prop !== "prepare")
          return Reflect.get(target, prop).bind?.(target) ?? Reflect.get(target, prop);
        return (sql: string) =>
          sql.startsWith("UPDATE purge_queue")
            ? { bind: () => ({ run: async () => Promise.reject(new Error("d1 down")) }) }
            : target.prepare(sql);
      },
    });
    const target = {
      ...env,
      DB: flakyDb,
      IMAGES: {
        delete: async (key: string) => {
          if (key === "images/rec-1") throw new Error("r2 down");
          await env.IMAGES.delete(key);
        },
      },
    } as unknown as Cloudflare.Env;

    await expect(runScheduled(target)).rejects.toThrow();

    expect(await count("SELECT COUNT(*) AS n FROM purge_queue WHERE target = 'rec-2'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM purge_queue WHERE target = 'rec-1'")).toBe(1);
  });

  it("skips rows that have used up their attempts", async () => {
    await env.DB.prepare(
      "INSERT INTO purge_queue (kind, target, attempts, created_at) VALUES ('image', 'exhausted-img', 10, 1)",
    ).run();
    await runScheduled();
    const row = await env.DB.prepare(
      "SELECT attempts FROM purge_queue WHERE target = 'exhausted-img'",
    ).first<{
      attempts: number;
    }>();
    expect(row?.attempts).toBe(10);
  });

  it("handles at most 50 rows per run", async () => {
    await env.DB.prepare("DELETE FROM purge_queue").run();
    const stmt = env.DB.prepare(
      "INSERT INTO purge_queue (kind, target, created_at) VALUES ('image', ?, 1)",
    );
    await env.DB.batch(Array.from({ length: 55 }, (_, i) => stmt.bind(`bulk-${i}`)));
    await runScheduled();
    expect(await count("SELECT COUNT(*) AS n FROM purge_queue")).toBe(5);
    await runScheduled();
    expect(await count("SELECT COUNT(*) AS n FROM purge_queue")).toBe(0);
  });
});
