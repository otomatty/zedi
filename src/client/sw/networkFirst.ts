// src/shared/stagingGate.ts の STAGING_GATE_ERROR と同じ値。sw.js は 1 ファイルに収める必要があり、
// shared を import すると client との共有チャンクに分かれてビルドが失敗するため複製している
// （一致は networkFirst.test.ts で確かめる）。
const STAGING_GATE_ERROR = "staging_gate";

export interface NetworkFirstDeps {
  fetch: (request: Request) => Promise<Response>;
  caches: {
    open: (
      name: string,
    ) => Promise<{ put: (request: Request, response: Response) => Promise<void> }>;
    delete: (name: string) => Promise<boolean>;
    match: (request: Request, options: { cacheName: string }) => Promise<Response | undefined>;
  };
  cacheName: string;
}

const isNoStore = (response: Response) =>
  /(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get("Cache-Control") ?? "");

// 門番の 401 はセッションの終了ではない。本文は呼び出し側が読むので clone で調べる。
async function isStagingGate(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  try {
    const body = (await response.clone().json()) as { error?: unknown } | null;
    return body?.error === STAGING_GATE_ERROR;
  } catch {
    return false;
  }
}

/** キャッシュは最適化にすぎない: 書き込み・削除の失敗で、ネットワークから得た応答を捨てない。 */
export async function networkFirst(request: Request, deps: NetworkFirstDeps): Promise<Response> {
  let response: Response;
  try {
    response = await deps.fetch(request);
  } catch {
    return (await deps.caches.match(request, { cacheName: deps.cacheName })) ?? Response.error();
  }
  try {
    if (response.ok && !isNoStore(response)) {
      const cache = await deps.caches.open(deps.cacheName);
      await cache.put(request, response.clone());
    } else if (
      (response.status === 401 || response.status === 403) &&
      !(await isStagingGate(response))
    ) {
      // The session ended, or has not passed the second factor: data cached for an earlier
      // session must not outlive it or be shown before the second step.
      await deps.caches.delete(deps.cacheName);
    }
  } catch {
    // Quota exceeded, `Vary: *` and similar: serve the fresh response without caching it.
  }
  return response;
}
