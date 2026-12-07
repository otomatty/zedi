/**
 * Mutation results use unit tests only. The workerd integration runner cannot
 * evaluate any mutants, even with coverage analysis disabled.
 * There is no full run. Pass --mutate, or use `bun run test:mutation:changed`,
 * which picks changed implementations and the implementations of changed tests
 * (scripts/mutation/targets.mjs). Scores are informational (Issue #1159).
 *
 * 判定には単体テストだけを使う。workerd の統合テストではカバレッジ分析を
 * 無効にしてもミュータントを判定できない。
 * 全体実行はない。--mutate を渡すか、`bun run test:mutation:changed` を使う。
 * 後者は変わった実装と、変わったテストの対応先を選ぶ（scripts/mutation/targets.mjs）。
 * スコアでは実行を失敗させない（Issue #1159）。
 */
const reporters = ["clear-text", "progress", "json"];
if (["1", "true"].includes(process.env.STRYKER_HTML_REPORT)) {
  reporters.push("html");
}

export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.config.ts" },
  // 空にして、--mutate なしで全体実行が始まらないようにする（空のままだと Stryker はテスト 0 件でエラー終了する）。
  mutate: [],
  tempDirName: ".stryker-tmp",
  // リポジトリ直下で動かすため、サンドボックスにテストと無関係なものをコピーしない。
  ignorePatterns: [
    ".agents",
    ".claude",
    ".cursor",
    ".github",
    ".husky",
    "docs",
    "reports",
    "CHANGELOG.md",
  ],
  reporters,
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  htmlReporter: { fileName: "reports/mutation/mutation.html" },
  thresholds: { high: 85, low: 75, break: null },
};
