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
    } else if (response.status === 401 || response.status === 403) {
      // The session ended, or has not passed the second factor: data cached for an earlier
      // session must not outlive it or be shown before the second step.
      await deps.caches.delete(deps.cacheName);
    }
  } catch {
    // Quota exceeded, `Vary: *` and similar: serve the fresh response without caching it.
  }
  return response;
}
