// @vitest-environment happy-dom
import * as Y from "yjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDraftRoom } from "./draftRoom";
import { markdownToNodes } from "./markdownToDoc";

interface FakeProvider {
  synced: boolean;
  ws: { bufferedAmount: number; readyState: number } | null;
  handlers: Set<(synced: boolean) => void>;
  destroy: () => void;
  doc: unknown;
  args: unknown[];
  events: string[];
}

const fake = vi.hoisted(() => ({
  providers: [] as FakeProvider[],
  get provider(): FakeProvider | null {
    return this.providers[0] ?? null;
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
    ws: { bufferedAmount: number; readyState: number } | null = {
      bufferedAmount: 0,
      readyState: 1,
    };
    handlers = new Set<(synced: boolean) => void>();
    events: string[] = [];
    destroy = vi.fn();
    constructor(...args: unknown[]) {
      fake.providers.push(Object.assign(this, { doc: args[2], args }) as unknown as FakeProvider);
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
  fake.providers = [];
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
});

describe("書き込みの送信と確認", () => {
  /** 確認用の接続(2 つ目)が作られるまで進める。 */
  const verifier = async () => {
    await vi.advanceTimersByTimeAsync(60);
    return fake.providers[1] as FakeProvider;
  };
  const written = () => fake.providers[0]?.doc as Y.Doc;
  const deliver = (to: FakeProvider, from: Y.Doc = written()) =>
    Y.applyUpdate(to.doc as Y.Doc, Y.encodeStateAsUpdate(from));
  const sync = (provider: FakeProvider) => {
    provider.synced = true;
    provider.handlers.forEach((handler) => handler(true));
  };

  it("送信が終わるまで待ち、そのあと別の接続で部屋に書いた分があると確かめてから成功する", async () => {
    const room = openDraftRoom("page-1");
    room.write(markdownToNodes("本文"));
    const provider = fake.provider as FakeProvider;
    (provider.ws as { bufferedAmount: number }).bufferedAmount = 100;
    let done = false;
    const flushed = room.flushed().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(200);
    expect(fake.providers).toHaveLength(1);
    (provider.ws as { bufferedAmount: number }).bufferedAmount = 0;
    const check = await verifier();
    expect(check.args[1]).toBe("page-1");
    expect(check.doc).not.toBe(provider.doc);
    sync(check);
    await vi.advanceTimersByTimeAsync(500);
    expect(done).toBe(false);
    deliver(check);
    await vi.advanceTimersByTimeAsync(100);
    await flushed;
    expect(done).toBe(true);
    expect(check.destroy).toHaveBeenCalled();
  });

  it("確認用の接続だけ BroadcastChannel を使わない(同じブラウザの書き手の状態で通らないように)", async () => {
    const room = openDraftRoom("page-1");
    room.write(markdownToNodes("本文"));
    void room.flushed().catch(() => undefined);
    const check = await verifier();
    expect(check.args[3]).toMatchObject({ party: "page-room", disableBc: true });
    const writer = fake.provider as FakeProvider;
    expect((writer.args[3] as { disableBc?: boolean }).disableBc).toBeUndefined();
  });

  it("確認用の接続は、端末内の写しを使わない", async () => {
    const { IndexeddbPersistence } = await import("y-indexeddb");
    vi.mocked(IndexeddbPersistence).mockClear();
    const room = openDraftRoom("page-1");
    room.write(markdownToNodes("本文"));
    void room.flushed().catch(() => undefined);
    await verifier();
    expect(IndexeddbPersistence).toHaveBeenCalledTimes(1);
  });

  it("部屋に書いた分がないままなら、10 秒で失敗し、確認用の接続も閉じる", async () => {
    const room = openDraftRoom("page-1");
    room.write(markdownToNodes("本文"));
    const failed = expect(room.flushed()).rejects.toThrow("did not receive");
    const check = await verifier();
    sync(check);
    await vi.advanceTimersByTimeAsync(10_100);
    await failed;
    expect(check.destroy).toHaveBeenCalled();
  });

  it("確認用の接続がつながらなければ失敗し、閉じる", async () => {
    const room = openDraftRoom("page-1");
    room.write(markdownToNodes("本文"));
    const failed = expect(room.flushed()).rejects.toThrow("did not sync");
    const check = await verifier();
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    expect(check.destroy).toHaveBeenCalled();
  });

  it("送信が 5 秒たっても終わらないとき、5 秒ちょうどではまだ待ち、その次の確認で失敗する", async () => {
    const room = openDraftRoom("page-1");
    const provider = fake.provider as FakeProvider;
    (provider.ws as { bufferedAmount: number }).bufferedAmount = 1;
    let state = "pending";
    room.flushed().catch(() => (state = "failed"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(state).toBe("pending");
    await vi.advanceTimersByTimeAsync(50);
    expect(state).toBe("failed");
  });

  it("切れている(ws がない・開いていない)ときは、書き込めたとみなさず失敗する", async () => {
    const room = openDraftRoom("page-1");
    (fake.provider as { ws: null }).ws = null;
    await expect(room.flushed()).rejects.toThrow("not connected");
    (fake.provider as { ws: unknown }).ws = { bufferedAmount: 0, readyState: 3 };
    await expect(room.flushed()).rejects.toThrow("not connected");
    expect(fake.providers).toHaveLength(1);
  });

  it("送信の途中で切れても、成功にしない", async () => {
    const room = openDraftRoom("page-1");
    const provider = fake.provider as FakeProvider;
    (provider.ws as { bufferedAmount: number }).bufferedAmount = 10;
    const failed = expect(room.flushed()).rejects.toThrow("not connected");
    await vi.advanceTimersByTimeAsync(100);
    provider.ws = null;
    await vi.advanceTimersByTimeAsync(100);
    await failed;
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
