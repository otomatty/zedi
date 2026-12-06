/**
 * Chunks that the service worker must not precache. The sign-in network scene pulls in
 * three.js, which is large, and the sign-in screen is not usable offline anyway. The page
 * fetches the chunk from the network when a wide screen needs it (the worker passes
 * uncached assets through to `fetch`).
 * Service Worker が保存しないチャンク。サインイン画面のネットワーク描画は three.js を含んで大きく、
 * サインイン画面はオフラインでは使えない。必要になったときにネットワークから取る。
 */
export const PRECACHE_EXCLUDED = /^assets\/authNetworkScene-[^/]+\.js$/;

/**
 * Whether a bundle file (relative to the output directory) goes into the precache list.
 * ビルド成果物のファイル（出力先からの相対パス）を保存一覧に入れるかを判定する。
 * @param {string} file
 * @returns {boolean}
 */
export function isPrecached(file) {
  return file.startsWith("assets/") && !file.endsWith(".map") && !PRECACHE_EXCLUDED.test(file);
}
