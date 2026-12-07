export interface RouteDef<T> {
  path: string;
  value: T;
}

export interface RouteMatch<T> {
  value: T;
  params: Record<string, string>;
  path: string;
}

export interface HistoryLike {
  location: { pathname: string };
  pushState(data: unknown, unused: string, url: string): void;
  replaceState(data: unknown, unused: string, url: string): void;
  addEventListener(type: "popstate", listener: () => void): void;
  removeEventListener(type: "popstate", listener: () => void): void;
}

function splitPath(path: string): string[] {
  return path.split("/").filter((segment) => segment.length > 0);
}

// 不正なパーセントエンコード(例: `%E0%A4%A`)は null。
function decodeSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function matchRoute<T>(
  routes: readonly RouteDef<T>[],
  pathname: string,
): RouteMatch<T> | null {
  const actual = splitPath(pathname);
  for (const route of routes) {
    const expected = splitPath(route.path);
    if (expected.length !== actual.length) continue;
    const params: Record<string, string> = {};
    const ok = expected.every((segment, i) => {
      const value = actual[i] as string;
      if (segment.startsWith(":")) {
        const decoded = decodeSegment(value);
        if (decoded === null) return false;
        params[segment.slice(1)] = decoded;
        return true;
      }
      return segment === value;
    });
    if (ok) return { value: route.value, params, path: pathname };
  }
  return null;
}

export interface Router<T> {
  current(): RouteMatch<T> | null;
  navigate(to: string, options?: { replace?: boolean }): void;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

export function createRouter<T>(routes: readonly RouteDef<T>[], history: HistoryLike): Router<T> {
  const listeners = new Set<() => void>();
  let current = matchRoute(routes, history.location.pathname);
  const update = () => {
    current = matchRoute(routes, history.location.pathname);
    listeners.forEach((listener) => listener());
  };
  history.addEventListener("popstate", update);

  return {
    current: () => current,
    navigate(to, options) {
      if (options?.replace) history.replaceState(null, "", to);
      else history.pushState(null, "", to);
      update();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      history.removeEventListener("popstate", update);
      listeners.clear();
    },
  };
}

// 修飾キーや別タブ指定はブラウザに任せる。
export function shouldInterceptClick(
  event: {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    defaultPrevented: boolean;
  },
  anchor: { origin: string; target: string; hasDownload: boolean },
  currentOrigin: string,
): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasDownload) return false;
  return anchor.origin === currentOrigin;
}
