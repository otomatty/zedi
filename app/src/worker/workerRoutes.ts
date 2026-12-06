/** Top-level Wrangler Worker routes. / Wrangler のトップレベルで設定した Worker のルート。 */
export const WORKER_ROUTES = ["/", "/api/*", "/parties/*", "/test-idp/*"] as const;

/**
 * Match exact routes and wildcard path prefixes.
 * 完全一致のルートとワイルドカードのパス接頭辞を照合する。
 */
export function isWorkerRoute(pathname: string): boolean {
  return WORKER_ROUTES.some((route) =>
    route.endsWith("*") ? pathname.startsWith(route.slice(0, -1)) : pathname === route,
  );
}
