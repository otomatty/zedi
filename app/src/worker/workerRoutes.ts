export const WORKER_ROUTES = ["/", "/api/*", "/parties/*", "/test-idp/*"] as const;

export function isWorkerRoute(pathname: string): boolean {
  return WORKER_ROUTES.some((route) =>
    route.endsWith("*") ? pathname.startsWith(route.slice(0, -1)) : pathname === route,
  );
}
