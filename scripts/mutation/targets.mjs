// Unit tests do not load these files. Remove an entry when unit tests cover it.
// If a new file's mutants are all NoCoverage, add unit tests or list it here.
// 単体テストが読み込まないファイル。単体テストを足したら一覧から外す。
// 新しいファイルのミュータントがすべて NoCoverage なら、単体テストを書くか一覧に足す。
export const INTEGRATION_ONLY = [
  "src/client/App.tsx",
  "src/client/accountApi.ts",
  "src/client/editor/SuggestionList.tsx",
  "src/client/editor/WikiLinkChip.tsx",
  "src/client/main.tsx",
  "src/client/pages/AiChatPage.tsx",
  "src/client/session.ts",
  "src/client/sw/sw.ts",
  "src/testIdp/index.ts",
  "src/worker/accountRoutes.ts",
  "src/worker/app.tsx",
  "src/worker/auth.ts",
  "src/worker/db/d1Schema.ts",
  "src/worker/db/schema.ts",
  "src/worker/index.ts",
  "src/worker/pageRoom.ts",
  "src/worker/realtime/authorize.ts",
  "src/worker/secondFactor/context.ts",
  "src/worker/secondFactor/manageRoutes.ts",
  "src/worker/secondFactor/passkeyRoutes.ts",
  "src/worker/secondFactor/routes.ts",
  "src/worker/secondFactor/session.ts",
  "src/worker/secondFactor/store.ts",
  "src/worker/services/access.ts",
  "src/worker/services/accountDeletion.ts",
  "src/worker/services/aiClient.ts",
  "src/worker/services/aiRoutes.ts",
  "src/worker/services/aiUsage.ts",
  "src/worker/services/cost.ts",
  "src/worker/services/notes.ts",
  "src/worker/services/pages.ts",
  "src/worker/services/purgeQueue.ts",
];

// Type-only files leave no runtime code. Exclude them because Stryker fails when it finds no tests that load them.
// 実行時に何も残らない型だけのファイル。Stryker が読み込むテストを見つけられず失敗するので外す。
export const TYPE_ONLY = ["src/shared/types.ts"];

/**
 * @param {string} appPath
 * @returns {boolean}
 */
export function isMutationTarget(appPath) {
  return (
    appPath.startsWith("src/") &&
    /\.tsx?$/.test(appPath) &&
    !/\.(?:test\.tsx?|d\.ts)$/.test(appPath) &&
    !appPath.startsWith("src/worker/integration/") &&
    !INTEGRATION_ONLY.includes(appPath) &&
    !TYPE_ONLY.includes(appPath)
  );
}

/**
 * @typedef {{ status: string, similarity: number | null, srcSha: string, dstSha: string, path: string, oldPath: string | null }} RawDiffEntry
 */

/**
 * `git diff --raw -z -M --full-index` の出力を読む。R と C だけパスが 2 つ続く。
 * @param {string} output
 * @returns {RawDiffEntry[]}
 */
export function parseRawDiff(output) {
  const tokens = output.split("\0");
  const entries = [];
  for (let i = 0; i < tokens.length;) {
    const meta = /^:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+) ([A-Z])(\d*)$/.exec(tokens[i++]);
    if (!meta) continue;
    const [, srcSha, dstSha, status, digits] = meta;
    const similarity = digits ? Number(digits) : null;
    if (status === "R" || status === "C") {
      entries.push({ status, similarity, srcSha, dstSha, oldPath: tokens[i++], path: tokens[i++] });
    } else {
      entries.push({ status, similarity, srcSha, dstSha, oldPath: null, path: tokens[i++] });
    }
  }
  return entries;
}

/**
 * 中身が変わったファイルのパス。blob が同じ名前変更・移動と削除は含めない。
 * 類似度 100% でも行の並べ替えなら blob は違うので、類似度では判断しない。
 * 移動先の blob ID が全部 0 なら Git が ID を出せていないので、変わったものとして扱う。
 * @param {RawDiffEntry[]} entries
 * @returns {string[]}
 */
export function changedContentPaths(entries) {
  return entries
    .filter(({ status, srcSha, dstSha }) => {
      if (status === "A" || status === "M" || status === "C") return true;
      if (status !== "R") return false;
      return srcSha !== dstSha || /^0+$/.test(dstSha);
    })
    .map(({ path }) => path);
}

/**
 * テストファイルが対応する実装ファイルの候補。
 * workerd の統合テストは Stryker が実行できないので対応先を持たない。
 * @param {string} testPath
 * @returns {string[]}
 */
export function counterpartCandidates(testPath) {
  if (!testPath.startsWith("src/") || !/\.test\.tsx?$/.test(testPath)) return [];
  if (testPath.startsWith("src/worker/integration/") || /\.worker\.test\.tsx?$/.test(testPath)) {
    return [];
  }
  const slash = testPath.lastIndexOf("/");
  const dir = testPath.slice(0, slash + 1);
  const base = testPath.slice(slash + 1).split(".")[0];
  return [`${dir}${base}.ts`, `${dir}${base}.tsx`];
}

/**
 * 変わったテストの対応先のうち、実在するもの。
 * @param {string[]} repoPaths
 * @param {(path: string) => boolean} exists
 * @returns {string[]}
 */
function existingCounterparts(repoPaths, exists) {
  return repoPaths.flatMap(counterpartCandidates).filter(exists);
}

/**
 * @param {string[]} repoPaths
 * @returns {string[]}
 */
function uniqueSorted(repoPaths) {
  return [...new Set(repoPaths)].sort();
}

/**
 * @param {string[]} contentPaths 中身が変わったファイル
 * @param {(path: string) => boolean} exists
 * @returns {string[]}
 */
export function selectChangedTargets(contentPaths, exists) {
  return uniqueSorted([...contentPaths, ...existingCounterparts(contentPaths, exists)]).filter(
    isMutationTarget,
  );
}

/**
 * @param {string[]} contentPaths 中身が変わったファイル
 * @param {(path: string) => boolean} [exists]
 * @returns {string[]}
 */
export function selectSkippedIntegrationOnly(contentPaths, exists = () => true) {
  return uniqueSorted([...contentPaths, ...existingCounterparts(contentPaths, exists)]).filter(
    (path) => INTEGRATION_ONLY.includes(path),
  );
}
