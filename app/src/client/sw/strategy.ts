/**
 * - `cacheFirst`: ハッシュ付きのビルド成果物は変わらないので、保存済みの写しが常に正しい。
 * - `appShell`: 画面遷移はネットワークを試し、失敗したら保存済みの `index.html`。
 * - `networkFirst`: オフラインで開くのに要るデータ。最後の応答を保持する。
 * - `network`: それ以外（認証・検索・AI・リアルタイム・書き込み）はブラウザに任せる。
 */
export type Strategy = "cacheFirst" | "appShell" | "networkFirst" | "network";

/** サインアウト時と API が 401 を返したときに消す。 */
export const API_CACHE = "zedi-api-v1";

const OFFLINE_DATA = [
  /^\/api\/me$/,
  /^\/api\/notes(?:\/[^/]+(?:\/(?:pages|tags|pinned))?)?$/,
  /^\/api\/pages\/[^/]+$/,
];

export function strategyFor(
  request: { url: string; method: string; mode: RequestMode },
  origin: string,
): Strategy {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== origin) return "network";
  const path = url.pathname;
  if (path.startsWith("/api/") || path.startsWith("/parties/")) {
    return request.mode !== "navigate" && OFFLINE_DATA.some((p) => p.test(path))
      ? "networkFirst"
      : "network";
  }
  if (request.mode === "navigate") return "appShell";
  if (path.startsWith("/assets/")) return "cacheFirst";
  return "network";
}
