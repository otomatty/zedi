---
name: stryker-mutation-diff
description: >
  Run Stryker on changed implementations (and the implementations of changed tests) under src/ to verify how well the unit tests detect changes.
  List eligible files, run the changed-file mutation tests, and review the Markdown report for
  Survived and NoCoverage mutants.
---

# Stryker mutation tests for changed app files

Use this skill after changing files under `src/` to check whether the unit tests detect changes in behavior.

## Run the changed-file tests

1. From the repository root, list the changed files eligible for mutation testing.

   ```bash
   bun run test:mutation:changed:list
   ```

2. Run mutation tests for those files. The command exits successfully without running Stryker if there are no eligible changes.

   ```bash
   bun run test:mutation:changed
   ```

   To use the branch diff against `main`, set `STRYKER_DIFF_BASE=main` for both the list and the run. In Bash, prefix each command with the assignment.

   ```bash
   STRYKER_DIFF_BASE=main bun run test:mutation:changed:list
   STRYKER_DIFF_BASE=main bun run test:mutation:changed
   ```

   In Windows PowerShell:

   ```powershell
   $env:STRYKER_DIFF_BASE = 'main'; bun run test:mutation:changed:list; bun run test:mutation:changed; Remove-Item Env:STRYKER_DIFF_BASE
   ```

3. After a run produces a report, read its Markdown summary.

   ```bash
   bun run mutation:report:summary -- --stdout-only
   ```

4. Review `Survived` mutants for missing assertions and `NoCoverage` mutants for behaviors the unit tests never exercise. Add tests or strengthen assertions, then rerun the changed-file tests. If all mutants in a new file show `NoCoverage`, add unit tests or add the file to `INTEGRATION_ONLY`.

## Scope and reports

- The runner selects changed implementations plus, for each changed test (`foo.test.ts`, `foo.node.test.ts`, ...), the existing `foo.ts` or `foo.tsx` in the same directory. Pure renames (same blob, even at 100% similarity; reordered lines still count) and deletions select nothing. `*.worker.test.ts` and `src/worker/integration/` tests select nothing.
- Stryker targets `.ts` and `.tsx` files under `src/`, excluding tests, type declarations, `src/worker/integration/`, and files listed in `INTEGRATION_ONLY`.
- Stryker evaluates mutants using only the Node and happy-dom unit tests configured in `vitest.config.ts`. The workerd integration tests (`*.worker.test.ts`) cannot evaluate mutants.
- `INTEGRATION_ONLY` lists files the unit tests do not load. Verify those files with workerd integration tests or browser smoke tests, and use coverage and strong assertions to check test strength. Remove a file from the list when unit tests cover it.
- The score does not fail the run (`thresholds.break: null`). Stryker uses 85 and 75 as its high and low display thresholds. Per-file thresholds have yet to be set. There is no full run; the last full run (2026-11-19, 81 files before the exclusions) scored about 77% among mutants for which tests ran.
- Reports are under `reports/mutation/`. The summary reads `mutation.json`. Set `STRYKER_HTML_REPORT=1` to enable the optional HTML report.

## References

- [Stryker configuration](../../../stryker.config.mjs)
- [Target selection and exclusions](../../../scripts/mutation/targets.mjs)
- [Changed-file runner](../../../scripts/mutation/runChanged.mjs)
- [Markdown report summarizer](../../../scripts/mutation/summarize.mjs)
