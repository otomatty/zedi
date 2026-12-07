#!/usr/bin/env node
// 0006 より前からあるページの title_key を、アプリと同じ正規化(normalizePageKey)で作り直す(Issue #1220)。
// 0006 は SQLite の lower/trim で埋めたため、全角英字や全角スペースを含むタイトルはリンクと一致しない。何度実行しても同じ結果。
// 候補を読み、直す文を 1 ファイルで実行する(失敗すれば D1 が全体を戻す)。`--dry-run` は表示だけ。
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  collectTitleKeyCandidates,
  repairTitleKeyStatements,
  titleKeyCandidatesSql,
} from "../src/worker/db/titleKeyRepair.ts";
import { normalizePageKey } from "../src/worker/realtime/pageIndex.ts";

const root = join(import.meta.dirname, "..");
const USAGE = `Usage:
  node scripts/repairTitleKeys.mjs --remote [--env production] [--dry-run]
  node scripts/repairTitleKeys.mjs --local [--persist-to <dir>] [--dry-run]`;

function fail(message) {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

const { values } = parseArgs({
  options: {
    remote: { type: "boolean", default: false },
    local: { type: "boolean", default: false },
    env: { type: "string" },
    "persist-to": { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});
if (values.remote === values.local) fail("Choose exactly one of --remote and --local.");
if (values["persist-to"] && !values.local) fail("--persist-to only works with --local.");

const target = [
  values.remote ? "--remote" : "--local",
  ...(values.env ? ["--env", values.env] : []),
  ...(values["persist-to"] ? ["--persist-to", values["persist-to"]] : []),
];

const d1 = (args, stdio) =>
  execFileSync("bunx", ["wrangler", "d1", "execute", "DB", ...target, ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    stdio,
  });

// 1 回で全件を読むと wrangler の出力が maxBuffer を超えるので、seq で区切って読む。
const PAGE_SIZE = 500;
const rows = await collectTitleKeyCandidates((afterSeq, limit) => {
  const [result] = JSON.parse(
    d1(
      ["--json", "--command", titleKeyCandidatesSql(afterSeq, limit)],
      ["ignore", "pipe", "inherit"],
    ),
  );
  return result?.results ?? [];
}, PAGE_SIZE);
const statements = repairTitleKeyStatements(rows, normalizePageKey);
console.log(
  `${rows.length} pages read (${values.remote ? "remote" : "local"} D1), ${statements.length} to repair.`,
);

if (statements.length === 0) process.exit(0);

if (values["dry-run"]) {
  for (const { id, title, title_key } of rows) {
    const next = normalizePageKey(title);
    if (next !== title_key)
      console.log(`  ${id}: ${JSON.stringify(title_key)} -> ${JSON.stringify(next)}`);
  }
  console.log("\nDry run: nothing changed.");
  process.exit(0);
}

const dir = mkdtempSync(join(tmpdir(), "zedi-title-keys-"));
try {
  const file = join(dir, "repair.sql");
  writeFileSync(file, `${statements.join("\n")}\n`);
  d1(["--file", file, "--yes"], "inherit");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`Done. Repaired ${statements.length} pages. Run again to confirm 0 are left.`);
