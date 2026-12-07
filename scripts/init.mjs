#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { linkAgentMirrors } from "./setup-agent-mirrors.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skipBuild = process.env.SKIP_BUILD === "1" || process.argv.includes("--skip-build");

/**
 * @param {string} label
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ optional?: boolean }} [opts]
 */
function run(label, cmd, args, opts = {}) {
  console.log(`\n[INFO] ${label}`);
  const result = spawnSync(cmd, args, {
    cwd: repoRoot,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    if (opts.optional) {
      console.warn(`[WARN] ${label} — finished with warnings (non-blocking)`);
      return;
    }
    process.exit(result.status ?? 1);
  }
}

/**
 * @param {string} cmd
 * @returns {boolean}
 */
function hasCommand(cmd) {
  const which = process.platform === "win32" ? "where" : "command";
  const whichArg = process.platform === "win32" ? [cmd] : ["-v", cmd];
  const result = spawnSync(which, whichArg, {
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  return result.status === 0;
}

console.log("");
console.log("===============================");
console.log("  Zedi Init");
console.log("===============================");

if (!hasCommand("bun")) {
  console.error("[ERROR] Bun is not installed. Install from https://bun.sh/");
  process.exit(1);
}

run("Bun version", "bun", ["--version"]);

if (hasCommand("node")) {
  run("Node.js version", "node", ["--version"]);
} else {
  console.warn("[WARN] Node.js is not installed. Some tools may not work without it.");
}

if (!hasCommand("git")) {
  console.error("[ERROR] Git is not installed.");
  process.exit(1);
}
run("Git version", "git", ["--version"]);

run("Installing dependencies (repository root: lint, format, Git hooks)", "bun", ["install"]);
run("Setting up Git hooks (husky)", "bunx", ["husky"]);

const appDir = path.join(repoRoot, "app");
console.log("\n[INFO] Installing dependencies (app/)");
const appInstall = spawnSync("bun", ["install"], {
  cwd: appDir,
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (appInstall.status !== 0) {
  process.exit(appInstall.status ?? 1);
}

const devVars = path.join(appDir, ".dev.vars");
const devVarsExample = path.join(appDir, ".dev.vars.example");
if (!fs.existsSync(devVars)) {
  if (!fs.existsSync(devVarsExample)) {
    console.error("[ERROR] app/.dev.vars.example is missing. Cannot create app/.dev.vars.");
    process.exit(1);
  }
  console.log("\n[INFO] Creating app/.dev.vars from app/.dev.vars.example...");
  fs.copyFileSync(devVarsExample, devVars);
  console.warn(
    "[WARN] app/.dev.vars holds local-only values; edit it if you need real credentials.",
  );
} else {
  console.log("\n[INFO] app/.dev.vars already exists, skipping.");
}

if (skipBuild) {
  console.log("\n[INFO] Skipping lint/build (SKIP_BUILD=1 or --skip-build).");
} else {
  console.log("\n[INFO] Verifying setup...");
  run("Lint", "bun", ["run", "lint", "--quiet"], { optional: true });
  console.log("\n[INFO] Build (app/)");
  const appBuild = spawnSync("bun", ["run", "build"], {
    cwd: appDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (appBuild.status !== 0) {
    process.exit(appBuild.status ?? 1);
  }
}

console.log("\n[INFO] Linking agent mirrors (.agents → .claude / .cursor)");
try {
  linkAgentMirrors(repoRoot);
} catch (err) {
  const message = err instanceof Error ? err.message : "Failed to link agent mirrors.";
  console.error(`[ERROR] ${message}`);
  process.exit(1);
}

console.log("");
console.log("===============================");
console.log("  Setup complete!");
console.log("===============================");
console.log("");
console.log("  Quick start:");
console.log("    cd app && bun run dev:worker   http://localhost:8787");
console.log("    cd app && bun run test         unit and workerd integration tests");
console.log("    bun run lint                   linter (repository root)");
console.log("");
console.log("  Agent skills canonical path: .agents/");
console.log("  See CONTRIBUTING.md for workflow.");
console.log("");
