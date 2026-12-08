import { useCallback, useSyncExternalStore } from "hono/jsx/dom";
import { fetchMe } from "./api";
import { markSignInEnded } from "./lib/signInEnded";
import { clearOfflineData } from "./offline";
import { createSessionStore, type SessionState } from "./lib/session";

export const session = createSessionStore(fetchMe, {
  // 別の端末から終えられた。この端末に残る写しは、利用者の操作によるサインアウトと同じく捨てる。
  onSignInEnded: () => {
    markSignInEnded();
    void clearOfflineData().catch(() => {});
  },
});

export function useSession(): SessionState {
  const subscribe = useCallback((notify: () => void) => session.subscribe(notify), []);
  return useSyncExternalStore(subscribe, session.get);
}
