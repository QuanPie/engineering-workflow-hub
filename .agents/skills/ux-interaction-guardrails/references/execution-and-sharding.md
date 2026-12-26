# Non-Silent Multi-File CLI, True `prescribedFix` Fast-Path, Auto-Backfilled `lint`/`tsc` Baseline, `HEAD`-Differential `G5` & `G6` Directive Guard

Load this orchestration reference in the Lead Agent when coordinating Mode A refactoring or Mode B read-only audits.

## 1. Zero-Config Clean-`HEAD` Baseline, Pinned Shard Plan SSOT (`planId`) & Scope vs. Pre-Existing Debt

1. **Step 0 Zero-Manual-Setup `HEAD` Lock**: `--probe`, `--sync-profile`, `--start-session`, and `--run-gates` auto-discover local `eslint`/`biome` and `tsc --noEmit` across root and subpackages (even when `tsc` only appears inside `"build": "tsc -b && vite build"` or `qualityGates` was empty), auto-capturing `qualityGateBaseline`, `preExistingGitDirtyFiles`, `localeSymmetryBaseline`, and `.ux/shard-plan.json` (`planId`).
2. **Repair Scope vs. Pre-Existing Debt Boundary**: Untouched pre-existing dirty git files (`preExistingGitDirtyFiles`) are excluded from `G4` Final Judge (`preExistingDirtyGitExcludedCount`), and pre-existing `HEAD` locale key gaps (`preExistingHeadMissingKeys`) are ratcheted in `G5_I18N_LOCALE_ASYMMETRY` and `--merge-shared-writes` so ONLY newly introduced asymmetries block convergence.
3. **Single Source of Truth (`planId`)**: `--switch-mode`, `--compact`, and `--shard-context` share `.ux/shard-plan.json` 1-to-1; non-active shard IDs immediately return `SHARD_NOT_FOUND_ABORT`.

## 2. Non-Silent `--verdicts-file`, Materialized `prescribedFix` Fast-Path, `G6` Directive Guard & `O(1)` Judge Prompt

- **Non-Silent Multi-Arg CLI (`--verdicts-file`)**: Accepts repeated `--verdicts-file` flags and unquoted shell-expanded `.json` globs (`filesIngestedCount` verified), while failing loud (`EXIT=2`) on conflicting primary command flags (`CONFLICTING_MULTI_COMMAND_FLAGS_FAIL_LOUD`) or unknown flags (`UNKNOWN_CLI_FLAG_FAIL_LOUD`).
- **True Zero-Cascade `prescribedFix` + `--verify-fix` Fast-Path**: Applying a Judge `prescribedFix` and running `ux-scan.js --verify-fix <file>` directly stamps `judgeHash` (`prescribed-fix-fast-path`) in `.ux/audit-ledger.json` using standalone occurrence-delta matching (immune to `dark:*` sibling tokens and stale `.ux/verdicts-judge.json` files).
- **`G6_SIDE_EFFECT_OR_DIRECTIVE_TAMPER` (`< 15ms` `git diff` Guard)**: Blocks unauthorized deletion or injection of `eslint-disable`, `@ts-expect-error`, `@ts-ignore`, or `biome-ignore` comments and undeclared out-of-shard `.ts`/`.js` edits unless signed off via `--lead-fix` or `--allow-directive-edits`.
- **`O(1)` Token-Disciplined `readyJudgePrompt`**: Uses a 1-file minimal schema template (`< 680` chars regardless of whether 2 or 36+ files are in `missingJudgeFiles`) plus mandatory `--validate-verdicts` self-check.
