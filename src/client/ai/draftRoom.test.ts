// @vitest-environment happy-dom
import * as Y from "yjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDraftRoom } from "./draftRoom";
import { markdownToNodes } from "./markdownToDoc";

const fake = vi.hoisted(() => ({
  provider: null as null | {
    synced: boolean;
    ws: { bufferedAmount: number } | null;
    handlers: Set<(synced: boolean) => void>;
    destroy: () => void;
    doc: unknown;
    args: unknown[];
    events: string[];
  },
  persistence: null as null | { name: string; destroy: () => void },
}));

vi.mock("y-indexeddb", () => ({
  IndexeddbPersistence: vi.fn(function (name: string) {
    fake.persistence = { name, destroy: vi.fn() };
    return fake.persistence;
  }),
}));

vi.mock("y-partyserver/provider", () => ({
  default: class {
    synced = false;
    ws: { bufferedAmount: number } | null = { bufferedAmount: 0 };
    handlers = new Set<(synced: boolean) => void>();
    events: string[] = [];
    destroy = vi.fn();
    constructor(...args: unknown[]) {
      fake.provider = Object.assign(this, { doc: args[2], args });
    }
    on(event: string, handler: (synced: boolean) => void) {
      this.events.push(`on:${event}`);
      this.handlers.add(handler);
    }
    off(event: string, handler: (synced: boolean) => void) {
      this.events.push(`off:${event}`);
      this.handlers.delete(handler);
    }
  },
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  fake.provider = null;
  fake.persistence = null;
});

describe("openDraftRoom", () => {
  it("ページの部屋に、ページと同じ名前の端末内の写しつきでつなぐ", () => {
    openDraftRoom("page-1");
    expect(fake.persistence?.name).toBe("zedi:page:page-1");
    expect(fake.provider?.args[0]).toBe(location.host);
    expect(fake.provider?.args[1]).toBe("page-1");
    expect(fake.provider?.args[3]).toEqual({ party: "page-room", protocol: "ws" });
  });

  it("https のページからは wss でつなぐ", () => {
    const happyDOM = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM;
    happyDOM.setURL("https://zedi.example/");
    openDraftRoom("page-1");
    expect(fake.provider?.args[3]).toEqual({ party: "page-room", protocol: "wss" });
    happyDOM.setURL("http://localhost:3000/");
  });

  it("sync の通知だけを待ち、つながらなかった通知(false)では解決しない。解決したら待ち時間の見張りは外す", async () => {
    const room = openDraftRoom("page-1");
    let settled = false;
    const synced = room.synced().then(() => (settled = true));
    expect(fake.provider?.events).toEqual(["on:sync"]);
    fake.provider?.handlers.forEach((handler) => handler(false));
    await Promise.resolve();
    expect(settled).toBe(false);
    fake.provider?.handlers.forEach((handler) => handler(true));
    await synced;
    expect(fake.provider?.events).toEqual(["on:sync", "off:sync"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fake.provider?.events).toEqual(["on:sync", "off:sync"]);
  });

  it("時間切れでも sync の待ちを外す", async () => {
    const room = openDraftRoom("page-1");
    const failed = expect(room.synced()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    expect(fake.provider?.events).toEqual(["on:sync", "off:sync"]);
  });

  it("つながったとき(sync)に解決し、つながらないまま 10 秒たつと失敗する", async () => {
    const room = openDraftRoom("page-1");
    const synced = room.synced();
    fake.provider?.handlers.forEach((handler) => handler(false));
    fake.provider?.handlers.forEach((handler) => handler(true));
    await expect(synced).resolves.toBeUndefined();
    expect(fake.provider?.handlers.size).toBe(0);

    const stuck = room.synced();
    const failed = expect(stuck).rejects.toThrow("did not sync");
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    expect(fake.provider?.handlers.size).toBe(0);
  });

  it("すでにつながっていれば、すぐ解決する", async () => {
    const room = openDraftRoom("page-1");
    (fake.provider as { synced: boolean }).synced = true;
    await expect(room.synced()).resolves.toBeUndefined();
  });

  it("本文は共有文書の default に書く", () => {
    const room = openDraftRoom("page-1");
    room.write(markdownToNodes("本文"));
    const doc = fake.provider?.doc as Y.Doc;
    expect(doc.getXmlFragment("default").length).toBe(1);
  });

  it("送信が終わるまで待ち、終わってから少し置く。終わらなければ失敗する", async () => {
    const room = openDraftRoom("page-1");
    const provider = fake.provider as { ws: { bufferedAmount: number } };
    provider.ws.bufferedAmount = 100;
    let done = false;
    const flushed = room.flushed().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(false);
    provider.ws.bufferedAmount = 0;
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    await flushed;
    expect(done).toBe(true);

    provider.ws.bufferedAmount = 5;
    const never = expect(room.flushed()).rejects.toThrow("did not receive");
    await vi.advanceTimersByTimeAsync(6_000);
    await never;
  });

  it("送信が 5 秒たっても終わらないとき、5 秒ちょうどではまだ待ち、その次の確認で失敗する", async () => {
    const room = openDraftRoom("page-1");
    (fake.provider as { ws: { bufferedAmount: number } }).ws.bufferedAmount = 1;
    let state = "pending";
    room.flushed().catch(() => (state = "failed"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(state).toBe("pending");
    await vi.advanceTimersByTimeAsync(50);
    expect(state).toBe("failed");
  });

  it("つながっていない(ws がない)ときは待たずに少し置くだけ", async () => {
    const room = openDraftRoom("page-1");
    (fake.provider as { ws: null }).ws = null;
    const flushed = room.flushed();
    await vi.advanceTimersByTimeAsync(400);
    await expect(flushed).resolves.toBeUndefined();
  });

  it("閉じるとき、接続と端末内の写しをやめる", () => {
    const room = openDraftRoom("page-1");
    room.destroy();
    expect(fake.provider?.destroy).toHaveBeenCalled();
    expect(fake.persistence?.destroy).toHaveBeenCalled();
    const doc = fake.provider?.doc as Y.Doc | undefined;
    expect(doc?.isDestroyed).toBe(true);
  });
});
