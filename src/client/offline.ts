import type { QueryClient } from "@tanstack/query-core";
import { useCallback, useSyncExternalStore } from "hono/jsx/dom";
import type { PageDetail } from "../shared/types";
import { ApiError, createPage } from "./api";
import { createPageOutbox, type FlushResult, type PendingPage } from "./lib/outbox";

/**
 * sw/strategy.ts の API_CACHE の接頭辞。import しない: アプリと共有するモジュールにすると、
 * クラシック Service Worker が読み込めないチャンクになる。
 */
export const API_CACHE_PREFIX = "zedi-api-";

export const pageDocName = (pageId: string): string => `zedi:page:${pageId}`;

const OUTBOX_KEY = "zedi:outbox:pages";

function deviceStorage(): Pick<Storage, "getItem" | "setItem"> {
  try {
    localStorage.getItem(OUTBOX_KEY);
    return localStorage;
  } catch {
    // Storage blocked (private mode, policies): keep the queue for this tab only.
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  }
}

/** 再試行で直らない status。401（オフライン中のセッション切れ）・408・425・429・5xx・通信失敗はキューに残す。 */
const PERMANENT_STATUSES = new Set([400, 403, 404, 409, 410, 413, 422]);

export const isPermanentRefusal = (error: unknown): boolean =>
  error instanceof ApiError && PERMANENT_STATUSES.has(error.status);

export const pageOutbox = createPageOutbox(deviceStorage(), {
  key: OUTBOX_KEY,
  isPermanent: isPermanentRefusal,
});

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === OUTBOX_KEY) pageOutbox.reload();
  });
}

export async function syncPendingPages(client: QueryClient): Promise<FlushResult> {
  const result = await pageOutbox.flush(async (page) => {
    await createPage(page.noteId, page.title, page.id);
  });
  for (const page of [...result.sent, ...result.refused]) {
    void client.invalidateQueries({ queryKey: ["pages", page.noteId] });
    void client.invalidateQueries({ queryKey: ["page", page.id] });
  }
  // New titles are searchable at once, so cached results (kept 10 s) must not hide them.
  if (result.sent.length > 0) void client.invalidateQueries({ queryKey: ["search"] });
  return result;
}

export const pendingPageDetail = (page: PendingPage): PageDetail => ({
  id: page.id,
  noteId: page.noteId,
  title: page.title,
  preview: "",
  updatedAt: page.createdAt,
  role: "editor",
});

export function usePendingPages(): readonly PendingPage[] {
  const subscribe = useCallback((notify: () => void) => pageOutbox.subscribe(notify), []);
  return useSyncExternalStore(subscribe, pageOutbox.all);
}

export function useOnline(): boolean {
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener("online", notify);
    window.addEventListener("offline", notify);
    return () => {
      window.removeEventListener("online", notify);
      window.removeEventListener("offline", notify);
    };
  }, []);
  return useSyncExternalStore(subscribe, () => navigator.onLine);
}

/** サインアウト時に呼び、次の利用者が読めないようにする（オフライン中はサインアウトできないので、通常キューは空）。 */
export async function clearOfflineData(): Promise<void> {
  pageOutbox.clear();
  // 手順ごとに独立させる: 片方の失敗でもう片方を飛ばさない(次の利用者に読ませない)。
  const results = await Promise.allSettled([clearCaches(), clearPageDatabases()]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;
}

async function clearCaches(): Promise<void> {
  if (!("caches" in window)) return;
  const names = await caches.keys();
  await Promise.all(
    names.filter((n) => n.startsWith(API_CACHE_PREFIX)).map((n) => caches.delete(n)),
  );
}

async function clearPageDatabases(): Promise<void> {
  const databases = (await indexedDB.databases?.()) ?? [];
  await Promise.all(
    databases
      .map((db) => db.name)
      .filter((name): name is string => !!name && name.startsWith("zedi:page:"))
      .map(
        (name) =>
          new Promise<void>((resolve) => {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = request.onerror = request.onblocked = () => resolve();
          }),
      ),
  );
}
