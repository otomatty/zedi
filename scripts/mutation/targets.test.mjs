import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INTEGRATION_ONLY,
  TYPE_ONLY,
  changedContentPaths,
  counterpartCandidates,
  isMutationTarget,
  parseRawDiff,
  selectChangedTargets,
  selectSkippedIntegrationOnly,
} from "./targets.mjs";

function hasRuntimeCode(source) {
  const runtimeDeclaration =
    /^[ \t]*(?:export[ \t]+)?(?:async[ \t]+|abstract[ \t]+)?(?:const|let|var|function|class|enum)\b/m;
  const runtimeExport = /^[ \t]*(?:export\b(?:[ \t]+default\b|[ \t]*[={*])|module\.exports\b)/m;
  const commentsOrStrings =
    /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/g;
  const code = source.replace(commentsOrStrings, (token) => token.replace(/[^\r\n]/g, "~"));
  return runtimeDeclaration.test(code) || runtimeExport.test(code);
}

// Runtime code detection / 実行時コードの検出
describe("hasRuntimeCode", () => {
  it.each([
    "export type X = string",
    "export interface A {}",
    'import type { A } from "./a"',
    'export type { A } from "./a"',
    'export type * from "./a"',
    "// export const x = 1",
    "/*\n  export const x = 1\n*/",
    'type X = "export default {}"',
  ])("allows %j", (source) => {
    expect(hasRuntimeCode(source)).toBe(false);
  });

  it.each([
    "export const x = 1",
    "  export default {}",
    "export = value",
    "export { a }",
    'export * from "./a"',
    "module.exports = {}",
    "enum E {}",
  ])("rejects %j", (source) => {
    expect(hasRuntimeCode(source)).toBe(true);
  });
});

// Mutation target rules / Mutation の対象判定
describe("isMutationTarget", () => {
  it.each(["src/client/lib/outbox.ts", "src/client/ui/SearchPalette.tsx"])(
    "includes %s",
    (path) => {
      expect(isMutationTarget(path)).toBe(true);
    },
  );

  it.each([
    "src/client/lib/outbox.test.ts",
    "src/client/ui/SearchPalette.test.tsx",
    "src/worker/integration/pages.worker.test.ts",
    "src/worker/wranglerConfig.node.test.ts",
    "src/worker/integration/helpers.ts",
    "src/worker/integration/env.d.ts",
    "src/client/env.d.ts",
    "src/worker/app.tsx",
    "scripts/smoke.mjs",
    "vitest.config.ts",
    "src/client/styles.css",
  ])("excludes %s", (path) => {
    expect(isMutationTarget(path)).toBe(false);
  });

  it("excludes the type-only shared definitions", () => {
    expect(isMutationTarget("src/shared/types.ts")).toBe(false);
  });
});

// git diff --raw -z -M --full-index の解釈 / Parsing raw diff output
const sha = (c) => c.repeat(40);
const ZERO = "0".repeat(40);
const raw = (status, src, dst, ...paths) =>
  [`:100644 100644 ${src} ${dst} ${status}`, ...paths].join("\0") + "\0";

describe("parseRawDiff", () => {
  it("reads blob ids, status, similarity and paths, including renames with two paths", () => {
    const out =
      raw("M", sha("1"), sha("2"), "a.ts") +
      raw("A", ZERO, sha("3"), "b.ts") +
      raw("R095", sha("4"), sha("5"), "old.ts", "new.ts") +
      raw("D", sha("6"), ZERO, "c.ts") +
      raw("R100", sha("7"), sha("7"), "x", "y");
    expect(parseRawDiff(out)).toEqual([
      {
        status: "M",
        similarity: null,
        srcSha: sha("1"),
        dstSha: sha("2"),
        path: "a.ts",
        oldPath: null,
      },
      {
        status: "A",
        similarity: null,
        srcSha: ZERO,
        dstSha: sha("3"),
        path: "b.ts",
        oldPath: null,
      },
      {
        status: "R",
        similarity: 95,
        srcSha: sha("4"),
        dstSha: sha("5"),
        path: "new.ts",
        oldPath: "old.ts",
      },
      {
        status: "D",
        similarity: null,
        srcSha: sha("6"),
        dstSha: ZERO,
        path: "c.ts",
        oldPath: null,
      },
      { status: "R", similarity: 100, srcSha: sha("7"), dstSha: sha("7"), path: "y", oldPath: "x" },
    ]);
  });

  it("returns an empty list for empty output", () => {
    expect(parseRawDiff("")).toEqual([]);
  });

  it("reads copies with a similarity", () => {
    expect(parseRawDiff(raw("C075", sha("a"), sha("b"), "a.ts", "b.ts"))).toEqual([
      {
        status: "C",
        similarity: 75,
        srcSha: sha("a"),
        dstSha: sha("b"),
        path: "b.ts",
        oldPath: "a.ts",
      },
    ]);
  });
});

describe("changedContentPaths", () => {
  const entry = (status, path, similarity = null, srcSha = sha("1"), dstSha = sha("2")) => ({
    status,
    similarity,
    srcSha,
    dstSha,
    path,
    oldPath: null,
  });

  it("keeps added, modified and copied files", () => {
    expect(changedContentPaths([entry("A", "a"), entry("M", "m"), entry("C", "c", 100)])).toEqual([
      "a",
      "m",
      "c",
    ]);
  });

  it("keeps renames with a different blob below 100% similarity at the destination path", () => {
    expect(changedContentPaths([entry("R", "new", 99)])).toEqual(["new"]);
  });

  it("keeps an R100 rename whose blob changed (lines reordered)", () => {
    expect(changedContentPaths([entry("R", "new", 100, sha("1"), sha("2"))])).toEqual(["new"]);
  });

  it("drops a rename whose blob is the same", () => {
    expect(changedContentPaths([entry("R", "new", 100, sha("1"), sha("1"))])).toEqual([]);
  });

  it("keeps a rename whose destination blob id is all zeros (unstaged)", () => {
    expect(changedContentPaths([entry("R", "new", 100, sha("1"), ZERO)])).toEqual(["new"]);
  });

  it("drops deletions and type changes", () => {
    expect(changedContentPaths([entry("D", "gone"), entry("T", "t")])).toEqual([]);
  });
});

// テストと実装の対応 / Test to implementation mapping
describe("counterpartCandidates", () => {
  it.each([
    [
      "src/client/ui/AuthNetwork.behavior.test.tsx",
      ["src/client/ui/AuthNetwork.ts", "src/client/ui/AuthNetwork.tsx"],
    ],
    [
      "src/worker/stagingGate/token.node.test.ts",
      ["src/worker/stagingGate/token.ts", "src/worker/stagingGate/token.tsx"],
    ],
    ["src/client/lib/outbox.test.ts", ["src/client/lib/outbox.ts", "src/client/lib/outbox.tsx"]],
  ])("maps %s", (path, expected) => {
    expect(counterpartCandidates(path)).toEqual(expected);
  });

  it.each([
    "src/client/lib/outbox.ts",
    "src/worker/services/pages.worker.test.ts",
    "src/worker/integration/pages.test.ts",
    "scripts/mutation/targets.test.mjs",
    "README.md",
  ])("returns nothing for %s", (path) => {
    expect(counterpartCandidates(path)).toEqual([]);
  });
});

// Selection from Git paths / Git のパスからの抽出
describe("changed file selection", () => {
  const files = new Set([
    "src/client/lib/outbox.ts",
    "src/client/ui/SearchPalette.tsx",
    "src/client/ui/AuthNetwork.tsx",
    "src/worker/stagingGate/token.ts",
    "src/worker/services/pages.ts",
    "src/worker/app.tsx",
    "src/worker/index.ts",
  ]);
  const exists = (path) => files.has(path);
  const changed = [
    "src/worker/services/pages.ts",
    "admin/src/x.ts",
    "README.md",
    "app/src/client/lib/outbox.ts",
    "src/client/ui/SearchPalette.tsx",
    "src/worker/app.tsx",
    "src/client/lib/outbox.test.ts",
    "src/client/lib/outbox.ts",
    "src/client/ui/SearchPalette.tsx",
    "src/worker/services/pages.ts",
    "src/worker/app.tsx",
  ];

  it("returns unique repository-relative mutation targets in ascending order", () => {
    expect(selectChangedTargets(changed, exists)).toEqual([
      "src/client/lib/outbox.ts",
      "src/client/ui/SearchPalette.tsx",
    ]);
  });

  it("selects the implementation of a changed test", () => {
    expect(selectChangedTargets(["src/client/lib/outbox.test.ts"], exists)).toEqual([
      "src/client/lib/outbox.ts",
    ]);
    expect(selectChangedTargets(["src/client/ui/AuthNetwork.behavior.test.tsx"], exists)).toEqual([
      "src/client/ui/AuthNetwork.tsx",
    ]);
    expect(selectChangedTargets(["src/worker/stagingGate/token.node.test.ts"], exists)).toEqual([
      "src/worker/stagingGate/token.ts",
    ]);
  });

  it("selects nothing for a test without an existing implementation", () => {
    expect(selectChangedTargets(["src/worker/wranglerConfig.node.test.ts"], exists)).toEqual([]);
  });

  it("selects nothing for worker integration tests", () => {
    expect(
      selectChangedTargets(
        ["src/worker/services/pages.worker.test.ts", "src/worker/integration/outbox.test.ts"],
        exists,
      ),
    ).toEqual([]);
  });

  it("selects nothing when the counterpart is integration-only or type-only", () => {
    expect(
      selectChangedTargets(["src/worker/app.test.tsx", "src/shared/types.test.ts"], exists),
    ).toEqual([]);
  });

  it("deduplicates an implementation and its test changed together", () => {
    expect(
      selectChangedTargets(["src/client/lib/outbox.test.ts", "src/client/lib/outbox.ts"], exists),
    ).toEqual(["src/client/lib/outbox.ts"]);
  });

  it("returns only changed paths from the integration-only list", () => {
    expect(selectSkippedIntegrationOnly(changed)).toEqual([
      "src/worker/app.tsx",
      "src/worker/services/pages.ts",
    ]);
  });

  it("lists integration-only counterparts of changed tests as skipped", () => {
    expect(
      selectSkippedIntegrationOnly(
        ["src/worker/index.test.ts", "src/worker/services/pages.node.test.ts"],
        exists,
      ),
    ).toEqual(["src/worker/index.ts", "src/worker/services/pages.ts"]);
  });

  it("returns empty lists when there are no applicable changes", () => {
    expect(selectChangedTargets(["README.md"], exists)).toEqual([]);
    expect(selectSkippedIntegrationOnly(["README.md"], exists)).toEqual([]);
  });

  it("returns no mutation targets when only the shared types changed", () => {
    expect(selectChangedTargets(["src/shared/types.ts"], exists)).toEqual([]);
  });
});

// Integration-only list integrity / 対象外一覧の整合性
describe("INTEGRATION_ONLY", () => {
  it("contains unique paths to TypeScript source under src/", () => {
    expect(new Set(INTEGRATION_ONLY).size).toBe(INTEGRATION_ONLY.length);
    for (const path of INTEGRATION_ONLY) {
      expect(path).toMatch(/^src\/.+\.tsx?$/);
    }
  });

  it("contains only paths that exist relative to the repository root", () => {
    for (const path of INTEGRATION_ONLY) {
      expect(existsSync(new URL(`../../${path}`, import.meta.url)), path).toBe(true);
    }
  });
});

// Type-only list integrity / 型専用ファイル一覧の整合性
describe("TYPE_ONLY", () => {
  it("contains unique paths to .ts files under src/", () => {
    expect(new Set(TYPE_ONLY).size).toBe(TYPE_ONLY.length);
    for (const path of TYPE_ONLY) {
      expect(path).toMatch(/^src\/.+\.ts$/);
    }
  });

  it("contains only paths that exist relative to the repository root", () => {
    for (const path of TYPE_ONLY) {
      expect(existsSync(new URL(`../../${path}`, import.meta.url)), path).toBe(true);
    }
  });

  it("contains no runtime declarations", () => {
    for (const path of TYPE_ONLY) {
      const source = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
      expect(
        hasRuntimeCode(source),
        `Remove ${path} from TYPE_ONLY if it contains runtime code`,
      ).toBe(false);
    }
  });
});
