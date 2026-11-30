import { defineConfig } from "vitest/config";

/**
 * Unit tests run in Node by default. Files that need a DOM opt in with
 * `// @vitest-environment happy-dom`. Worker TSX files carry a
 * `@jsxImportSource hono/jsx` pragma, so the client default here does not leak.
 * 既定は Node 環境。DOM が必要なテストはファイル先頭のコメントで happy-dom を指定する。
 */
export default defineConfig({
  // Match the SPA build: plain CSS without the parent workspace’s PostCSS plugins.
  css: { postcss: {} },
  oxc: {
    jsx: { runtime: "automatic", importSource: "hono/jsx/dom" },
  },
  test: {
    // Script unit tests also run in Node.
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    // *.worker.test.ts run inside workerd via vitest.config.worker.ts.
    exclude: ["src/**/*.worker.test.ts"],
    environment: "node",
    server: {
      deps: {
        // Processed by Vite so tests can observe the Yjs calls the binding makes.
        inline: ["@tiptap/y-tiptap", "@tiptap/extension-collaboration"],
      },
    },
  },
});
