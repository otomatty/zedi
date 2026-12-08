import { IndexeddbPersistence } from "y-indexeddb";
import YProvider from "y-partyserver/provider";
import * as Y from "yjs";
import { pageDocName } from "../offline";
import type { DraftRoom } from "./createDraftPage";
import { fillFragment, type PmNode } from "./markdownToDoc";

const SYNC_TIMEOUT_MS = 10_000;
const FLUSH_TIMEOUT_MS = 5_000;
const POLL_MS = 50;
// 送信が終わっても、部屋が受け取って反映するまでの少しの間は閉じない。
const RECEIVE_GRACE_MS = 400;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function openDraftRoom(pageId: string): DraftRoom {
  const doc = new Y.Doc();
  // この端末にも写しを残す。後で開いたとき、届いていない分は Y.js が補う。
  const persistence = new IndexeddbPersistence(pageDocName(pageId), doc);
  const provider = new YProvider(location.host, pageId, doc, {
    party: "page-room",
    protocol: location.protocol === "https:" ? "wss" : "ws",
  });
  return {
    synced: () =>
      new Promise<void>((resolve, reject) => {
        if (provider.synced) return resolve();
        const timer = setTimeout(() => {
          provider.off("sync", onSync);
          reject(new Error("The page room did not sync"));
        }, SYNC_TIMEOUT_MS);
        const onSync = (synced: boolean) => {
          if (!synced) return;
          clearTimeout(timer);
          provider.off("sync", onSync);
          resolve();
        };
        provider.on("sync", onSync);
      }),
    write: (nodes: PmNode[]) => fillFragment(doc.getXmlFragment("default"), nodes),
    async flushed() {
      const deadline = Date.now() + FLUSH_TIMEOUT_MS;
      while ((provider.ws?.bufferedAmount ?? 0) > 0) {
        if (Date.now() > deadline) throw new Error("The page room did not receive the draft");
        await sleep(POLL_MS);
      }
      await sleep(RECEIVE_GRACE_MS);
    },
    destroy() {
      provider.destroy();
      void persistence.destroy();
      doc.destroy();
    },
  };
}
