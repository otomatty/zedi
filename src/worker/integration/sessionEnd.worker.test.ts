import { SELF, env, runDurableObjectAlarm } from "cloudflare:test";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/server";
import { getServerByName } from "partyserver";
import { describe, expect, it } from "vitest";
import type { PageRoom } from "../pageRoom";
import {
  BASE,
  api,
  cookieHeader,
  passSecondFactor,
  postSecondFactor,
  signInFirstFactor,
  uniqueEmail,
  type CookieJar,
} from "./helpers";
import { SoftAuthenticator } from "./softAuthenticator";

async function device(email: string): Promise<CookieJar> {
  const jar = await signInFirstFactor(email);
  await passSecondFactor(email, jar);
  return jar;
}

/** 同じ利用者が 2 台でサインインした状態。A は認証アプリと、消してよいパスキーを持つ。 */
async function twoDevices(label: string) {
  const email = uniqueEmail(label);
  const a = await device(email);
  const start = await postSecondFactor("/passkey/registration", a);
  const { options } = (await start.json()) as { options: PublicKeyCredentialCreationOptionsJSON };
  const passkey = await SoftAuthenticator.create();
  const confirm = await postSecondFactor("/passkey/registration/confirm", a, {
    response: await passkey.register(options, BASE),
  });
  expect(confirm.status).toBe(200);
  const b = await device(email);
  return { email, a, b, passkey };
}

const call = (method: string, path: string, jar: CookieJar) =>
  SELF.fetch(`${BASE}/api/second-factor${path}`, {
    method,
    headers: { origin: BASE, cookie: cookieHeader(jar) },
  });

const me = (jar: CookieJar) => api("/api/me", cookieHeader(jar));

function connect(pageId: string, jar: CookieJar) {
  return SELF.fetch(`${BASE}/parties/page-room/${pageId}`, {
    headers: { upgrade: "websocket", origin: BASE, cookie: cookieHeader(jar) },
  });
}

async function firstPageId(jar: CookieJar): Promise<string> {
  const { defaultNoteId } = (await (await me(jar)).json()) as { defaultNoteId: string };
  const res = await api(`/api/notes/${defaultNoteId}/pages`, cookieHeader(jar), {
    method: "POST",
    body: { title: "session end" },
  });
  return ((await res.json()) as { id: string }).id;
}

const sessionCount = async (email: string) =>
  (
    await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM session WHERE user_id = (SELECT id FROM user WHERE email = ?1)",
    )
      .bind(email)
      .first<{ n: number }>()
  )?.n;

describe("removing a method ends the other sessions", () => {
  it("ends every other session when a passkey is removed, and keeps this one", async () => {
    const { a, b, passkey } = await twoDevices("end-passkey");
    expect((await me(b)).status).toBe(200);
    expect((await call("DELETE", `/passkeys/${passkey.id}`, a)).status).toBe(204);
    expect((await me(b)).status).toBe(401);
    expect((await me(a)).status).toBe(200);
  });

  it("ends every other session when the app is removed", async () => {
    const { a, b } = await twoDevices("end-totp");
    expect((await call("DELETE", "/totp", a)).status).toBe(204);
    expect((await me(b)).status).toBe(401);
    expect((await me(a)).status).toBe(200);
  });

  it("refuses a WebSocket from an ended session and accepts the current one", async () => {
    const { a, b, passkey } = await twoDevices("end-ws");
    const pageId = await firstPageId(a);
    await call("DELETE", `/passkeys/${passkey.id}`, a);
    expect((await connect(pageId, b)).status).toBe(401);
    const ok = await connect(pageId, a);
    expect(ok.status).toBe(101);
    ok.webSocket?.accept();
    ok.webSocket?.close();
  });

  it("keeps the other sessions when the last method cannot be removed", async () => {
    const email = uniqueEmail("end-last");
    const a = await device(email);
    const b = await device(email);
    expect((await call("DELETE", "/totp", a)).status).toBe(409);
    expect(await sessionCount(email)).toBe(2);
    expect((await me(b)).status).toBe(200);
  });

  it("keeps the other sessions when the last method is a passkey that cannot be removed", async () => {
    const { email, a, passkey } = await twoDevices("end-last-passkey");
    expect((await call("DELETE", "/totp", a)).status).toBe(204);
    await signInFirstFactor(email);
    expect(await sessionCount(email)).toBe(2);
    expect((await call("DELETE", `/passkeys/${passkey.id}`, a)).status).toBe(409);
    expect(await sessionCount(email)).toBe(2);
  });

  it("keeps the other sessions when the passkey is not the user's", async () => {
    const { email, a } = await twoDevices("end-404");
    expect((await call("DELETE", "/passkeys/not-mine", a)).status).toBe(404);
    expect(await sessionCount(email)).toBe(2);
  });

  it("keeps the other sessions of another user", async () => {
    const mine = await twoDevices("end-mine");
    const other = await twoDevices("end-other");
    await call("DELETE", `/passkeys/${mine.passkey.id}`, mine.a);
    expect((await me(other.b)).status).toBe(200);
  });
});

describe("POST /api/second-factor/sessions/end-others", () => {
  it("ends the other sessions and keeps this one", async () => {
    const { email, a, b } = await twoDevices("others-ok");
    expect((await call("POST", "/sessions/end-others", a)).status).toBe(204);
    expect((await me(b)).status).toBe(401);
    expect((await me(a)).status).toBe(200);
    expect(await sessionCount(email)).toBe(1);
  });

  it("is refused for a session that has passed only Google", async () => {
    const email = uniqueEmail("others-pending");
    const a = await device(email);
    const pending = await signInFirstFactor(email);
    const res = await call("POST", "/sessions/end-others", pending);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "second_factor_required" });
    expect((await me(a)).status).toBe(200);
  });

  it("is refused without a session", async () => {
    const res = await SELF.fetch(`${BASE}/api/second-factor/sessions/end-others`, {
      method: "POST",
      headers: { origin: BASE },
    });
    expect(res.status).toBe(401);
  });
});

describe("the cookie cache does not keep an ended session alive", () => {
  async function endedWithCache(label: string) {
    const { email, a, b } = await twoDevices(label);
    expect((await me(b)).status).toBe(200);
    expect(cookieHeader(b)).toContain("session_data");
    await env.DB.prepare(
      "DELETE FROM session WHERE user_id = (SELECT id FROM user WHERE email = ?1) AND token = ?2",
    )
      .bind(email, decodeURIComponent(b.get("better-auth.session_token") ?? "").split(".")[0])
      .run();
    return { a, b };
  }

  it("answers /api/me with 401 while the cached cookie is still presented", async () => {
    const { b } = await endedWithCache("cache-me");
    expect((await me(b)).status).toBe(401);
  });

  it("refuses the WebSocket upgrade", async () => {
    const { a, b } = await endedWithCache("cache-ws");
    const pageId = await firstPageId(a);
    expect((await connect(pageId, b)).status).toBe(401);
  });

  it("leaves other APIs readable until the cache runs out", async () => {
    const { b } = await endedWithCache("cache-window");
    expect((await api("/api/notes", cookieHeader(b))).status).toBe(200);
  });
});

describe("an open WebSocket of an ended session", () => {
  it("is closed with 4401 at the next permission check while the other connection stays", async () => {
    const { a, b } = await twoDevices("room-end");
    const pageId = await firstPageId(a);
    const stub = await getServerByName(env.PageRoom as DurableObjectNamespace<PageRoom>, pageId);
    const open = async (jar: CookieJar) => {
      const res = await connect(pageId, jar);
      expect(res.status).toBe(101);
      const socket = res.webSocket as WebSocket;
      socket.accept();
      return socket;
    };
    const socketA = await open(a);
    const socketB = await open(b);
    const closed = new Promise<CloseEvent>((resolve) =>
      socketB.addEventListener("close", resolve, { once: true }),
    );
    try {
      expect((await call("POST", "/sessions/end-others", a)).status).toBe(204);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(await closed).toMatchObject({ code: 4401, reason: "session ended" });
      expect(socketA.readyState).toBe(WebSocket.OPEN);
    } finally {
      socketA.close(1000);
    }
  });

  it("ignores a session ID the client claims for itself", async () => {
    const { email, a, b } = await twoDevices("room-claim");
    const pageId = await firstPageId(a);
    const stub = await getServerByName(env.PageRoom as DurableObjectNamespace<PageRoom>, pageId);
    // 上書きされなければ生きている A の ID と見なされ、4401 で閉じられないはず。
    const { results } = await env.DB.prepare(
      "SELECT id, token FROM session WHERE user_id = (SELECT id FROM user WHERE email = ?1)",
    )
      .bind(email)
      .all<{ id: string; token: string }>();
    const aCookie = decodeURIComponent(cookieHeader(a));
    const aSession = results.find((row) => aCookie.includes(row.token));
    if (!aSession) throw new Error("session of device A not found");
    const res = await SELF.fetch(`${BASE}/parties/page-room/${pageId}`, {
      headers: {
        upgrade: "websocket",
        origin: BASE,
        cookie: cookieHeader(b),
        "x-zedi-session": aSession.id,
      },
    });
    expect(res.status).toBe(101);
    const socket = res.webSocket as WebSocket;
    socket.accept();
    const closed = new Promise<CloseEvent>((resolve) =>
      socket.addEventListener("close", resolve, { once: true }),
    );
    try {
      await call("POST", "/sessions/end-others", a);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(await closed).toMatchObject({ code: 4401 });
    } finally {
      if (socket.readyState === WebSocket.OPEN) socket.close(1000);
    }
  });
});
