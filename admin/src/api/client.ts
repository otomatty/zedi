const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "";

/** 本番では admin と API が別オリジンなので、`EventSource` など `adminFetch` を通さない呼び出しもこの関数で URL を組み立てる。 */
export function getApiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return baseUrl ? `${baseUrl.replace(/\/$/, "")}${normalized}` : normalized;
}

export async function adminFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = getApiUrl(path);
  const headers = new Headers(options.headers);

  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(url, {
    ...options,
    credentials: "include",
    headers,
  });
}

/** `message` が空・全空白、`statusText` が空のときは `fallback` に倒す（`??` ではなく trim 後の非空判定）。 */
export async function getErrorMessage(res: Response, fallback: string): Promise<string> {
  const body: unknown = await res.json().catch(() => null);
  const candidate =
    typeof body === "object" &&
    body !== null &&
    "message" in body &&
    typeof (body as { message?: unknown }).message === "string"
      ? (body as { message: string }).message
      : res.statusText;
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}
