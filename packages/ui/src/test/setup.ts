import "@testing-library/jest-dom/vitest";

/**
 * jsdom には `window.matchMedia` が無いため最小限のスタブを入れる。挙動を検証するテストは `vi.fn()` で上書きする。
 */
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
