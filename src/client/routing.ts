import { useCallback, useSyncExternalStore } from "hono/jsx/dom";
import { routes, type PageId } from "./routes";
import { createRouter, type HistoryLike, type RouteMatch } from "./lib/router";

export type { PageId };

const browserHistory: HistoryLike = {
  get location() {
    return window.location;
  },
  pushState: (data, unused, url) => window.history.pushState(data, unused, url),
  replaceState: (data, unused, url) => window.history.replaceState(data, unused, url),
  addEventListener: (type, listener) => window.addEventListener(type, listener),
  removeEventListener: (type, listener) => window.removeEventListener(type, listener),
};

export const router = createRouter<PageId>(routes, browserHistory);

export function useRoute(): RouteMatch<PageId> | null {
  const subscribe = useCallback((notify: () => void) => router.subscribe(notify), []);
  return useSyncExternalStore(subscribe, router.current);
}
