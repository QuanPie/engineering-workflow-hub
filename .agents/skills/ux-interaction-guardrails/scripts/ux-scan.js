#!/usr/bin/env node
/**
 * ux-scan.js - Modular zero-dependency Node.js UX scanner, R6 optical/DOM router,
 * 3-tier risk sharder (<=4 parallel Stage 1/2 shards) & dual-lock SHA-1 convergence gate.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_VERSION } from './lib/catalog.js';
import { findRepoRoot, readJsonSafe, inspectBaselineGuidelines, syncBaselineHeaderVersionIfSafe } from './lib/fs-and-baseline.js';
import { probeEnvironment } from './lib/env-probe.js';
import { loadProjectCssVarColors } from './lib/color-contrast.js';
import { loadAuditLedger, markFilesInLedger, loadOrMigrateProfile } from './lib/audit-ledger.js';
import { verifyConvergence } from './lib/convergence-gate.js';
import { runQualityGatesWithRatchet } from './lib/gate-and-verdict-ops.js';
import { runWriteOrValidateVerdictFile } from './lib/shared-write-and-schema.js';
import { runExtendSession, runSwitchMode } from './lib/session-and-fastpath.js';
import { runStartSession, runMigrateLedger, runMergeSharedWrites, runApplyVerdicts, runVerifyFix, runLeadFix } from './lib/cli-subcommands.js';
import { normalizeRolePresetInput } from './lib/semantic-anchors-and-idioms.js';
import { runShardContext, resolveScopedVerifyInputs, inspectProfileMigrationAlert } from './lib/shard-context-builder.js';
import { executeScanAndSerialize, formatConvergenceSummary } from './lib/scan-report-builder.js';
import { validateCliFlagsAndCollectMultiArgs } from './lib/session-diff-and-directives.js';

const HELP_TEXT = `ux-scan (v${SKILL_VERSION}) - Risk-Tiered UX Scanner, Pinned Shard Context & Dual-Lock Convergence Gate
Usage:
  node scripts/ux-scan.js --probe [projectRoot] [--out .ux/env-profile.json]
  node scripts/ux-scan.js [targetDirOrFile] --compact [--max-shards 4] [--deep-all] [--force-rescan]
  node scripts/ux-scan.js --shard-context <shardId> [targetDir]          (Pinned 1:1 mutex & +-4 line code context)
  node scripts/ux-scan.js --start-session [projectRoot]                  (Snapshot sessionBaselineHashes & shard-plan.json)
  node scripts/ux-scan.js --extend-session a.tsx,b.tsx [--reason "why"]  (Extend pinned shard plan for regression fixes)
  node scripts/ux-scan.js --switch-mode <refactor|audit>                 (Promote Mode B CONFIRMED_DEFECTs into Mode A shards)
  node scripts/ux-scan.js --write-verdict <outFile> '<json>'             (Subagent shift-left schema validation + atomic write)
  node scripts/ux-scan.js --validate-verdicts <verdictFile>              (Pre-return JSON + schema + alias validator)
  node scripts/ux-scan.js --merge-shared-writes [sourceOrAuto]           (AST CJK/TS/JSON dedupe + conflict + G5 symmetry merge)
  node scripts/ux-scan.js --verdicts-file .ux/shard-verdicts-*.json      (Lead batch commit; also --merge-shard-verdicts)
  node scripts/ux-scan.js --lead-fix a.tsx [--notes "why"]               (Lead direct fix without G2 modified-after-signoff)
  node scripts/ux-scan.js --verify-fix a.tsx,b.tsx                       (Closed-loop post-edit static + smoke check)
  node scripts/ux-scan.js --run-gates [--gate-timeout-ms 90000]          (Fail-loud lint/tsc clean-HEAD baseline ratchet)
  node scripts/ux-scan.js --verify-convergence [--mode refactor|audit] [--summary] [--browser-verified]
`;

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) { import('./ux-self-test.js'); return; }
  if (args.includes('--help') || args.includes('-h')) { process.stdout.write(HELP_TEXT); return; }
  const cliValidation = validateCliFlagsAndCollectMultiArgs(args);
  if (!cliValidation.ok) { process.stderr.write(`[UX-CLI FAIL-LOUD] ${cliValidation.error}\n`); console.log(JSON.stringify(cliValidation, null, 2)); process.exit(2); }

  const flagIdx = (name) => args.indexOf(name);
  const probeIdx = flagIdx('--probe'), outIdx = flagIdx('--out'), cfgIdx = flagIdx('--config');
  const shardIdx = flagIdx('--shard-size'), maxShardsIdx = flagIdx('--max-shards');
  const sinceIdx = flagIdx('--since'), filesIdx = flagIdx('--files'), shardCtxIdx = flagIdx('--shard-context');
  const verifyFixIdx = flagIdx('--verify-fix');
  const applyVerdictsIdx = flagIdx('--apply-verdicts') !== -1 ? flagIdx('--apply-verdicts') : flagIdx('--verdicts-file');
  const validateVerdictsIdx = flagIdx('--validate-verdicts'), writeVerdictIdx = flagIdx('--write-verdict');
  const mergeSharedIdx = flagIdx('--merge-shared-writes'), gateTimeoutIdx = flagIdx('--gate-timeout-ms');
  const extendSessionIdx = flagIdx('--extend-session'), leadFixIdx = flagIdx('--lead-fix');
  const rolePresetIdx = flagIdx('--role-preset'), switchModeIdx = flagIdx('--switch-mode');
  const reasonIdx = flagIdx('--reason'), shardTargetIdx = flagIdx('--shard');
  const markAuditedIdx = flagIdx('--mark-audited'), markJudgeIdx = flagIdx('--mark-judge-pass');
  const markOpenIdx = flagIdx('--mark-open') !== -1 ? flagIdx('--mark-open') : flagIdx('--mark-confirmed-defect');
  const fpIdx = flagIdx('--mark-false-positive'), archExcIdx = flagIdx('--mark-arch-exception');
  const defIdx = flagIdx('--mark-deferred'), allowExcIdx = flagIdx('--allow-exception');
  const notesIdx = flagIdx('--notes'), modFilesIdx = flagIdx('--modified-files');
  const scopeIdx = flagIdx('--scope'), modeIdx = flagIdx('--mode');
  const explicitMode = modeIdx !== -1 && args[modeIdx + 1] ? args[modeIdx + 1].toLowerCase() : null;

  const isMergeShardVerdicts = args.includes('--merge-shard-verdicts');
  const isPrescribedOnly = args.includes('--prescribed-only');
  const isStartSession = args.includes('--start-session'), isRunGates = args.includes('--run-gates');
  const allowSkippedGates = args.includes('--allow-skipped-gates');
  const isDryRun = args.includes('--dry-run'), allowAsymmetric = args.includes('--allow-asymmetric');
  const strictPreexistingLocales = args.includes('--strict-preexisting-locales'), allowDirectiveEdits = args.includes('--allow-directive-edits');
  const isSummary = args.includes('--summary') || args.includes('-s');
  const skipGateBaseline = args.includes('--skip-gate-baseline');
  const requireFullJudge = args.includes('--require-full-judge'), isMigrateLedger = args.includes('--migrate-ledger');
  const isVerifyConv = args.includes('--verify-convergence');
  const isAuditOnly = args.includes('--audit-only') || explicitMode === 'audit';
  const isSkipJudge = args.includes('--skip-judge'), isBrowserVerified = args.includes('--browser-verified');
  const isMarkModified = args.includes('--modified'), isSyncProfile = args.includes('--sync-profile');
  const isChanged = args.includes('--changed'), strictTitles = args.includes('--strict-titles');
  const forceRescan = args.includes('--force-rescan'), deepAll = args.includes('--deep-all');
  const isCompact = args.includes('--compact') && !args.includes('--full-json');
  const includeLow = args.includes('--include-low');
  const explicitCfg = cfgIdx !== -1 && args[cfgIdx + 1] ? path.resolve(args[cfgIdx + 1]) : null;
  const gateTimeoutMs = gateTimeoutIdx !== -1 && args[gateTimeoutIdx + 1] ? Number(args[gateTimeoutIdx + 1]) : null;

  if (probeIdx !== -1) {
    const nextArg = args[probeIdx + 1];
    const startDir = (nextArg && !nextArg.startsWith('--')) ? nextArg : process.cwd();
    const repoRoot = findRepoRoot(startDir, explicitCfg);
    const outPath = outIdx !== -1 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]) : path.join(repoRoot, '.ux', 'env-profile.json');
    syncBaselineHeaderVersionIfSafe(repoRoot);
    const existing = fs.existsSync(outPath) ? readJsonSafe(outPath) : null;
    const profile = probeEnvironment(repoRoot, existing?.ruleOverrides || null, startDir);
    if (existing?.workflowPreferences) profile.workflowPreferences = { ...profile.workflowPreferences, ...existing.workflowPreferences };
    if (Number(existing?.qualityGateTimeoutMs) >= 1000) profile.qualityGateTimeoutMs = existing.qualityGateTimeoutMs;
    if (Array.isArray(existing?.projectConventions) && existing.projectConventions.length > 0) profile.projectConventions = existing.projectConventions;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({ savedProfilePath: outPath, repoRoot, baselineStatus: inspectBaselineGuidelines(repoRoot), profile }, null, 2));
    return;
  }

  const mergeSharedHasArg = mergeSharedIdx !== -1 && args[mergeSharedIdx + 1] && !args[mergeSharedIdx + 1].startsWith('--');
  const valueFlagIndices = new Set([
    outIdx, cfgIdx, shardIdx, maxShardsIdx, sinceIdx, filesIdx, shardCtxIdx, verifyFixIdx, applyVerdictsIdx,
    validateVerdictsIdx, writeVerdictIdx, gateTimeoutIdx, extendSessionIdx, leadFixIdx, rolePresetIdx,
    switchModeIdx, reasonIdx, shardTargetIdx, markAuditedIdx, markJudgeIdx, markOpenIdx, fpIdx, archExcIdx,
    defIdx, allowExcIdx, notesIdx, modFilesIdx, scopeIdx, modeIdx, ...(mergeSharedHasArg ? [mergeSharedIdx] : [])
  ].filter((x) => x !== -1));
  const extraConsumed = new Set([...(writeVerdictIdx !== -1 ? [writeVerdictIdx + 2] : []), ...cliValidation.verdictConsumedIdx]);
  const positional = args.filter((a, idx) => !a.startsWith('--') && !extraConsumed.has(idx) && ![...valueFlagIndices].some((vIdx) => idx === vIdx + 1));
  const targetPath = path.resolve(positional[0] || process.cwd());
  const repoRoot = findRepoRoot(targetPath, explicitCfg);
  const cfgPath = explicitCfg || path.join(repoRoot, '.ux', 'env-profile.json');
  const profileExists = fs.existsSync(cfgPath);
  const profileMigrationAlert = !isSyncProfile ? inspectProfileMigrationAlert(cfgPath, repoRoot) : null;
  const profile = loadOrMigrateProfile(cfgPath, repoRoot, { allowWrite: isSyncProfile, hintTargetDir: targetPath });

  if (rolePresetIdx !== -1 && args[rolePresetIdx + 1]) {
    const nextRole = normalizeRolePresetInput(args[rolePresetIdx + 1], profile.rolePreset);
    if (!nextRole) { console.log(JSON.stringify({ ok: false, error: 'Allowed --role-preset: admin-governance, fast-operator, portal-workspace, standard-productivity, immersive-media, personal-utility' })); process.exit(2); }
    profile.rolePreset = nextRole;
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fs.writeFileSync(cfgPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
    if (!isSyncProfile && !isCompact) { console.log(JSON.stringify({ ok: true, savedProfilePath: cfgPath, rolePreset: profile.rolePreset }, null, 2)); return; }
  }
  if (isSyncProfile && !isCompact && !args.includes('--full-json') && !isVerifyConv) {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fs.writeFileSync(cfgPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({ ok: true, syncedProfilePath: cfgPath, schemaVersion: profile.schemaVersion, skillVersion: profile.skillVersion }, null, 2));
    return;
  }
  if (isStartSession) { console.log(JSON.stringify(runStartSession(repoRoot, profile, { skipGateBaseline, gateTimeoutMs }), null, 2)); return; }

  if (extendSessionIdx !== -1 && args[extendSessionIdx + 1]) {
    const res = runExtendSession(repoRoot, profile, args[extendSessionIdx + 1], { reason: reasonIdx !== -1 ? args[reasonIdx + 1] : undefined, shardId: shardTargetIdx !== -1 ? args[shardTargetIdx + 1] : undefined });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }
  if (switchModeIdx !== -1 && args[switchModeIdx + 1]) {
    const res = runSwitchMode(repoRoot, cfgPath, profile, args[switchModeIdx + 1]);
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }
  if (isRunGates) {
    const res = runQualityGatesWithRatchet(repoRoot, profile, loadAuditLedger(repoRoot), { timeoutMs: gateTimeoutMs, allowSkippedGates });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }
  if (isMigrateLedger) { console.log(JSON.stringify(runMigrateLedger(repoRoot, profile), null, 2)); return; }

  if (writeVerdictIdx !== -1 && args[writeVerdictIdx + 1]) {
    const res = runWriteOrValidateVerdictFile(repoRoot, args[writeVerdictIdx + 1], args[writeVerdictIdx + 2] ?? '-');
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exit(2);
    return;
  }
  if (validateVerdictsIdx !== -1 && args[validateVerdictsIdx + 1]) {
    const res = runWriteOrValidateVerdictFile(repoRoot, args[validateVerdictsIdx + 1], null);
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exit(2);
    return;
  }
  if (mergeSharedIdx !== -1) {
    const res = runMergeSharedWrites(repoRoot, profile, mergeSharedHasArg ? args[mergeSharedIdx + 1] : 'auto', { dryRun: isDryRun, allowAsymmetric, strictPreexistingLocales });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }
  if (isMergeShardVerdicts || applyVerdictsIdx !== -1) {
    if (!isMergeShardVerdicts && cliValidation.verdictInputList.length === 0) { console.log(JSON.stringify({ ok: false, errorCode: 'MISSING_VERDICTS_FILE_ARG', error: 'Pass >=1 file path to --verdicts-file' })); process.exit(2); }
    const res = runApplyVerdicts(repoRoot, profile, isMergeShardVerdicts ? 'auto' : cliValidation.verdictInputList);
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }
  if (leadFixIdx !== -1 && args[leadFixIdx + 1]) {
    const res = runLeadFix(repoRoot, profile, args[leadFixIdx + 1], notesIdx !== -1 ? args[notesIdx + 1] : (reasonIdx !== -1 ? args[reasonIdx + 1] : ''));
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }
  if (verifyFixIdx !== -1 && args[verifyFixIdx + 1]) {
    const res = runVerifyFix(repoRoot, profile, args[verifyFixIdx + 1], { prescribedOnly: isPrescribedOnly });
    console.log(JSON.stringify(res, null, 2));
    if (!res.staticFixClean) process.exit(2);
    return;
  }
  if (shardCtxIdx !== -1 && args[shardCtxIdx + 1]) {
    const res = runShardContext(repoRoot, profile, args[shardCtxIdx + 1], { targetPath, forceRescan, deepAll });
    const pretty = JSON.stringify(res, null, 2);
    console.log(Buffer.byteLength(pretty, 'utf8') > 11500 ? JSON.stringify(res) : pretty);
    if (!res.ok) process.exit(2);
    return;
  }
  if (markAuditedIdx !== -1 || markJudgeIdx !== -1 || markOpenIdx !== -1) {
    const csvArg = markAuditedIdx !== -1 ? cliValidation.markAuditedCsv : (markJudgeIdx !== -1 ? cliValidation.markJudgeCsv : cliValidation.markOpenCsv);
    const status = markOpenIdx !== -1 ? 'OPEN_ISSUES' : 'PASS';
    let dispositionType = null, dispositionReason = undefined;
    if (fpIdx !== -1) { dispositionType = 'false-positive'; dispositionReason = args[fpIdx + 1] || ''; }
    else if (defIdx !== -1) { dispositionType = 'deferred-debt'; dispositionReason = args[defIdx + 1] || ''; }
    else if (archExcIdx !== -1 || allowExcIdx !== -1) { dispositionType = 'architectural-exception'; dispositionReason = args[(archExcIdx !== -1 ? archExcIdx : allowExcIdx) + 1] || ''; }
    const res = markFilesInLedger(repoRoot, profile, csvArg, status, {
      notes: notesIdx !== -1 && args[notesIdx + 1] ? args[notesIdx + 1] : '',
      dispositionType, dispositionReason, isJudgeSignoff: markJudgeIdx !== -1, markModified: isMarkModified
    });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }

  const cssVars = loadProjectCssVarColors(repoRoot, profile.sourceRoots);
  if (isVerifyConv) {
    const scopedCsv = (filesIdx !== -1 && args[filesIdx + 1]) ? args[filesIdx + 1] : ((scopeIdx !== -1 && args[scopeIdx + 1]) ? args[scopeIdx + 1] : '');
    const { scopedScanned, hooks, scopedRelFilter } = resolveScopedVerifyInputs(repoRoot, targetPath, profile, scopedCsv, { strictTitles, includeLow, cssVars });
    const report = verifyConvergence(scopedScanned, hooks, repoRoot, loadAuditLedger(repoRoot), {
      auditOnly: isAuditOnly, mode: isAuditOnly ? 'audit' : 'refactor', skipJudge: isSkipJudge,
      requireFullJudge, deepAll, browserVerified: isBrowserVerified, strictPreexistingLocales, allowDirectiveEdits, profile, scopedRelFilter,
      explicitModifiedCsv: modFilesIdx !== -1 && args[modFilesIdx + 1] ? args[modFilesIdx + 1] : ''
    });
    console.log(JSON.stringify(isSummary ? formatConvergenceSummary(report) : report, null, 2));
    if (!report.converged) process.exit(2);
    return;
  }

  console.log(executeScanAndSerialize({
    args, filesIdx, sinceIdx, shardIdx, maxShardsIdx, isChanged, isCompact, includeLow,
    strictTitles, forceRescan, deepAll, repoRoot, targetPath, cfgPath, profileExists, profileMigrationAlert, profile, cssVars
  }));
}

main();
