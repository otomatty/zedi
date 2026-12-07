import { useCallback, useSyncExternalStore } from "hono/jsx/dom";
import { fetchMe } from "./api";
import { createSessionStore, type SessionState } from "./lib/session";

export const session = createSessionStore(fetchMe);

export function useSession(): SessionState {
  const subscribe = useCallback((notify: () => void) => session.subscribe(notify), []);
  return useSyncExternalStore(subscribe, session.get);
}
