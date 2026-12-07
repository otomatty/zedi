import { useSyncExternalStore } from "react";

/**
 * Tailwind の `md`(min-width 768px)と一致させる。
 */
export const MOBILE_BREAKPOINT = 768;

function mobileMediaQuery(): string {
  return `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;
}

function subscribe(onStoreChange: () => void): () => void {
  const mql = window.matchMedia(mobileMediaQuery());
  mql.addEventListener("change", onStoreChange);
  return () => mql.removeEventListener("change", onStoreChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(mobileMediaQuery()).matches;
}

/**
 * SSR では `window` が無いので false 扱い。
 */
function getServerSnapshot(): boolean {
  return false;
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
