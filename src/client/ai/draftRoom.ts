import { IndexeddbPersistence } from "y-indexeddb";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";
import { pageDocName } from "../offline";
import type { DraftRoom } from "./createDraftPage";
import { fillFragment, type PmNode } from "./markdownToDoc";

const SYNC_TIMEOUT_MS = 10_000;
const FLUSH_TIMEOUT_MS = 5_000;
const VERIFY_TIMEOUT_MS = 10_000;
const POLL_MS = 50;
const WS_OPEN = 1;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const clockOf = (doc: Y.Doc, clientId: number): number =>
  Y.decodeStateVector(Y.encodeStateVector(doc)).get(clientId) ?? 0;

const connect = (pageId: string, doc: Y.Doc, options: { disableBc?: boolean } = {}) =>
  new YProvider(location.host, pageId, doc, {
    party: "page-room",
    protocol: location.protocol === "https:" ? "wss" : "ws",
    ...options,
  });

function whenSynced(provider: YProvider, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (provider.synced) return resolve();
    const timer = setTimeout(() => {
      provider.off("sync", onSync);
      reject(new Error("The page room did not sync"));
    }, timeoutMs);
    const onSync = (synced: boolean) => {
      if (!synced) return;
      clearTimeout(timer);
      provider.off("sync", onSync);
      resolve();
    };
    provider.on("sync", onSync);
  });
}

// 送信が終わっても、サーバーが受け取った証拠にはならない(切れていれば捨てられる)。
// 端末内の写しを使わない別の接続で部屋の状態を読み、書いた分の clock が入っているかで確かめる。
async function confirmReceived(pageId: string, written: Y.Doc): Promise<void> {
  const target = clockOf(written, written.clientID);
  const check = new Y.Doc();
  // 同じブラウザの書き手から BroadcastChannel で状態を受け取ると、サーバーに届いていなくても確認が通ってしまう。
  const provider = connect(pageId, check, { disableBc: true });
  try {
    await whenSynced(provider, SYNC_TIMEOUT_MS);
    const deadline = Date.now() + VERIFY_TIMEOUT_MS;
    while (clockOf(check, written.clientID) < target) {
      if (Date.now() > deadline) throw new Error("The page room did not receive the draft");
      await sleep(POLL_MS);
    }
  } finally {
    provider.destroy();
    check.destroy();
  }
}

export function openDraftRoom(pageId: string): DraftRoom {
  const doc = new Y.Doc();
  // この端末にも写しを残す。後で開いたとき、届いていない分は Y.js が補う。
  const persistence = new IndexeddbPersistence(pageDocName(pageId), doc);
  const provider = connect(pageId, doc);
  return {
    synced: () => whenSynced(provider, SYNC_TIMEOUT_MS),
    write: (nodes: PmNode[]) => fillFragment(doc.getXmlFragment("default"), nodes),
    async flushed() {
      const deadline = Date.now() + FLUSH_TIMEOUT_MS;
      for (;;) {
        // 接続が切れていれば、送れていない。
        if (provider.ws?.readyState !== WS_OPEN) throw new Error("The page room is not connected");
        if (provider.ws.bufferedAmount === 0) break;
        if (Date.now() > deadline) throw new Error("The page room did not receive the draft");
        await sleep(POLL_MS);
      }
      await confirmReceived(pageId, doc);
    },
    destroy() {
      provider.destroy();
      void persistence.destroy();
      doc.destroy();
    },
  };
}
