#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  changedContentPaths,
  parseRawDiff,
  selectChangedTargets,
  selectSkippedIntegrationOnly,
} from "./targets.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

/**
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
}

const base = process.env.STRYKER_DIFF_BASE?.trim();
const changed = changedContentPaths(
  parseRawDiff(
    git([
      "diff",
      "--raw",
      "-z",
      "-M",
      "--full-index",
      "--end-of-options",
      base ? `${base}...HEAD` : "HEAD",
      "--",
    ]),
  ),
);
if (!base) {
  changed.push(
    ...git(["ls-files", "-z", "--others", "--exclude-standard"]).split("\0").filter(Boolean),
  );
}
const exists = (path) => existsSync(join(root, path));

const args = process.argv.slice(2);
if (args.includes("--list-skipped")) {
  for (const path of selectSkippedIntegrationOnly(changed, exists)) console.log(path);
  process.exit(0);
}

const targets = selectChangedTargets(changed, exists);
if (args.includes("--list")) {
  for (const path of targets) console.log(path);
  process.exit(0);
}

if (targets.length === 0) {
  console.error("runChanged: No changed mutation targets in src/.");
  process.exit(0);
}

const cli = fileURLToPath(
  new URL("../../node_modules/@stryker-mutator/core/bin/stryker.js", import.meta.url),
);
const result = spawnSync(process.execPath, [cli, "run", "--mutate", targets.join(","), ...args], {
  cwd: root,
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
