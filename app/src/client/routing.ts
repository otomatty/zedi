import { useCallback, useSyncExternalStore } from "hono/jsx/dom";
import { createRouter, type HistoryLike, type RouteMatch } from "./lib/router";

export type PageId = "notes" | "editor" | "new" | "ai" | "security";

const browserHistory: HistoryLike = {
  get location() {
    return window.location;
  },
  pushState: (data, unused, url) => window.history.pushState(data, unused, url),
  replaceState: (data, unused, url) => window.history.replaceState(data, unused, url),
  addEventListener: (type, listener) => window.addEventListener(type, listener),
  removeEventListener: (type, listener) => window.removeEventListener(type, listener),
};

export const router = createRouter<PageId>(
  [
    // `/` is the Worker's SSR landing page online; offline the cached app shell lands here.
    { path: "/", value: "notes" },
    { path: "/notes", value: "notes" },
    { path: "/notes/:id", value: "editor" },
    { path: "/n/:noteId", value: "notes" },
    { path: "/new", value: "new" },
    { path: "/ai", value: "ai" },
    { path: "/settings/security", value: "security" },
  ],
  browserHistory,
);

export function useRoute(): RouteMatch<PageId> | null {
  const subscribe = useCallback((notify: () => void) => router.subscribe(notify), []);
  return useSyncExternalStore(subscribe, router.current);
}
