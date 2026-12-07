import { useCallback, useSyncExternalStore } from "react";

/**
 * キーボードが覆う下端のインセット（px、無いときは 0）。`active` の間だけ `visualViewport` のリスナーを登録する。
 * iOS Safari は `innerHeight` が変わらず `visualViewport.height` だけ縮むので、その差と `offsetTop` から求める。
 * Android Chrome はレイアウトビューポート自体が縮み差が 0 付近になる。
 */
export function useVirtualKeyboardOffset(active: boolean): number {
  // `useSyncExternalStore` を使うことで「subscribe / unsubscribe」と
  // 「現在値の読み出し」が React の規約通り分離でき、effect 内で setState
  // する必要がなくなる（react-hooks/set-state-in-effect）。
  // Using `useSyncExternalStore` keeps subscribe / read split per React's
  // contract and avoids `setState` inside an effect body
  // (react-hooks/set-state-in-effect).
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!active || typeof window === "undefined") return noop;
      const vv = window.visualViewport;
      if (!vv) return noop;
      vv.addEventListener("resize", onChange);
      vv.addEventListener("scroll", onChange);
      return () => {
        vv.removeEventListener("resize", onChange);
        vv.removeEventListener("scroll", onChange);
      };
    },
    [active],
  );

  const getSnapshot = useCallback(() => {
    if (!active || typeof window === "undefined") return 0;
    const vv = window.visualViewport;
    if (!vv) return 0;
    return Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  }, [active]);

  // SSR は常に 0（キーボードは存在しない）。
  // SSR snapshot is always 0 — no virtual keyboard outside the browser.
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function noop(): void {
  // no-op cleanup used while inactive / when visualViewport is unsupported.
}

function getServerSnapshot(): number {
  return 0;
}
