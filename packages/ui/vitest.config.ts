import path from "path";
import { defineConfig } from "vitest/config";
import { createCoverageConfig } from "../../vitest.coverage.shared";

/**
 * Radix と本パッケージが同一の React インスタンスを共有するよう、ワークスペースルートの react を参照する。
 */
export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: {
      react: path.resolve(import.meta.dirname, "../../node_modules/react"),
      "react-dom": path.resolve(import.meta.dirname, "../../node_modules/react-dom"),
    },
    dedupe: ["react", "react-dom"],
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: [path.resolve(import.meta.dirname, "src/test/setup.ts")],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: createCoverageConfig({
      // In-house hooks/lib/sidebar only; flat `components/*.tsx` are shadcn vendored (AGENTS.md).
      // 自前実装のみ。直下の `components/*.tsx` は shadcn 由来のため母数から除外する。
      include: [
        "src/hooks/**/*.{ts,tsx}",
        "src/lib/**/*.{ts,tsx}",
        "src/components/sidebar/**/*.{ts,tsx}",
        "src/components/resizable.tsx",
      ],
    }),
  },
});
