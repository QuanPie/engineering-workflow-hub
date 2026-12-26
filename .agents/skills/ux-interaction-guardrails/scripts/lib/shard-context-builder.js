import fs from 'node:fs';
import path from 'node:path';
import { SKILL_VERSION, CURRENT_SCHEMA_VERSION, resolveCliCommand, isScopedIgnored } from './catalog.js';
import { walkUiFiles, buildSubagentPromptBrief } from './fs-and-baseline.js';
import { scanUrlSyncHooks } from './baseline-and-route-hooks.js';
import { buildUrlHookPseudoScannedFiles } from './line-and-surface-probes.js';
import { loadProjectCssVarColors } from './color-contrast.js';
import { scanFile } from './file-scanner.js';
import { applyCrossFileEntityClustering } from './entity-cluster.js';
import { buildDisjointShards } from './shard-formatter.js';
import { loadPinnedShardPlan } from './gate-and-verdict-ops.js';
import { loadAuditLedger, applyLedgerToScannedFiles, applyRuleDispositionSuppressions } from './audit-ledger.js';
import { extractFastSemanticSignals } from './semantic-anchors-and-idioms.js';
import { buildAnchoredDefectSpecs } from './locale-symmetry-and-prompts.js';
import { detectSharedWriteResources, inspectSharedWriteDescriptors, SUBAGENT_VERDICT_SCHEMA_EXAMPLE } from './shared-write-and-schema.js';

function findEnclosingSymbol(lines, line1) {
  for (let i = Math.min(lines.length - 1, line1 - 1); i >= Math.max(0, line1 - 90); i--) {
    const m = lines[i].match(/(?:export\s+(?:default\s+)?)?(?:function|const|class)\s+([A-Z][A-Za-z0-9_]*)/);
    if (m) return `${m[1]} (L${i + 1})`;
  }
  return 'top-level';
}

export function runShardContext(repoRoot, profile, shardId, options = {}) {
  const absRoot = path.resolve(repoRoot);
  const hasSubdirFilter = Boolean(options.targetPath && path.resolve(options.targetPath) !== absRoot);
  const scanTarget = hasSubdirFilter ? path.resolve(options.targetPath) : absRoot;
  const cssVars = loadProjectCssVarColors(absRoot, profile.sourceRoots);
  const allUi = walkUiFiles(scanTarget);
  const scanned = allUi.map((f) => scanFile(f, absRoot, profile, { cssVars }));
  applyCrossFileEntityClustering(scanned, profile);
  const hooks = scanUrlSyncHooks(absRoot, profile.sourceRoots);
  scanned.push(...buildUrlHookPseudoScannedFiles(hooks, scanned, absRoot, profile));
  const ledger = loadAuditLedger(absRoot);
  const isRefactorMode = ledger?.activeSessionMode === 'refactor' || profile?.workflowPreferences?.activeSessionMode === 'refactor';
  if (isRefactorMode && !options.forceRescan) applyRuleDispositionSuppressions(scanned, ledger, false, true);
  applyLedgerToScannedFiles(scanned, hooks, absRoot, ledger, { forceRescan: Boolean(options.forceRescan), deepAll: Boolean(options.deepAll) });
  const scanMap = new Map(scanned.map((s) => [s.file, s]));

  // [#3] Fix single-source-of-truth bug: targetPath defaults to absRoot on CLI, so check !hasSubdirFilter!
  const pinnedPlan = (!options.forceRescan && !hasSubdirFilter) ? loadPinnedShardPlan(absRoot) : null;
  const hasActivePinnedPlan = Boolean(pinnedPlan?.shards && Object.keys(pinnedPlan.shards).length > 0);
  let target = null;

  if (hasActivePinnedPlan) {
    const ps = pinnedPlan.shards[shardId];
    if (ps) {
      const validFiles = (ps.exclusiveWriteFiles || []).filter((rel) => fs.existsSync(path.join(absRoot, rel)));
      const pinnedDetails = validFiles.map((rel) => scanMap.get(rel) || {
        file: rel, hotspots: [], riskTier: 'tier1-high', surfacePolarity: profile?.themePolarity || 'light', semanticSurfaceTags: []
      });
      if (pinnedDetails.length > 0) {
        target = { ...ps, exclusiveWriteFiles: validFiles, fileDetails: pinnedDetails };
      }
    }
  } else {
    const actionable = isRefactorMode ? scanned.filter((sf) => sf.needsShardDispatch) : scanned;
    const shards = buildDisjointShards(actionable, profile.shardMaxFiles || 5, false, false, { repoRoot: absRoot });
    target = shards.find((s) => s.shardId === shardId) || null;
  }

  if (!target) {
    return {
      ok: false,
      errorCode: 'SHARD_NOT_FOUND_ABORT',
      shardId,
      planSource: hasActivePinnedPlan ? 'pinned-shard-plan' : 'dynamic-unpinned',
      ...(pinnedPlan?.planId ? { planId: pinnedPlan.planId, activeShardIds: Object.keys(pinnedPlan.shards) } : {}),
      subagentDirective: `STOP IMMEDIATELY and return { "shardId": "${shardId}", "aborted": true, "verdicts": [] } to Lead. NEVER pick or audit another shard!`,
      error: `Shard ${shardId} is not active in ${hasActivePinnedPlan ? '.ux/shard-plan.json' : 'the current shard plan'}; abort immediately to prevent mutex drift.`
    };
  }

  const briefObj = buildSubagentPromptBrief(absRoot, profile);
  const softCap = profile?.componentLinesSoftCap || 400;
  const hardCap = profile?.componentLinesHardCap || 700;
  const nearCapFiles = [];

  const richFiles = target.fileDetails.map((sf) => {
    const full = path.join(absRoot, sf.file);
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    const nearOrOverCap = lines.length >= Math.round(softCap * 0.85);
    if (nearOrOverCap) nearCapFiles.push(`${sf.file} (${lines.length}L)`);

    const findings = (sf.hotspots || []).filter((h) => h.severity !== 'low').slice(0, 12).map((h) => {
      const startL = Number(String(h.lines).split(/[-,]/)[0]) || 1;
      const from = Math.max(1, startL - 3), to = Math.min(lines.length, startL + 4);
      const codeWindow = [];
      for (let ln = from; ln <= to; ln++) codeWindow.push(`${ln === startL ? '>' : ' '}L${ln}: ${lines[ln - 1].slice(0, 130)}`);
      return { lines: h.lines, anchor: h.anchor, rule: h.rule, severity: h.severity, enclosingComponent: findEnclosingSymbol(lines, startL), fixHint: h.fixHint, codeContext: codeWindow.join('\n') };
    });

    const priorVerdict = sf.priorAuditVerdict || pinnedPlan?.shards?.[shardId]?.fileTriage?.priorVerdicts?.[sf.file] || null;
    const actionClass = priorVerdict ? 'MUST_FIX_CONFIRMED_DEFECT' : (findings.length > 0 ? 'TRIAGE_AND_FIX_STATIC_HOTSPOTS' : 'READ_ONLY_SEMANTIC_CHECK');
    if (findings.length === 0 && !priorVerdict) {
      return {
        file: sf.file, fixerActionClass: actionClass, lineCount: lines.length,
        tags: sf.semanticSurfaceTags || [], semanticSignalsSummary: extractFastSemanticSignals(lines),
        ...(nearOrOverCap ? { nearSoftCap: true } : {})
      };
    }
    const defectSpecs = priorVerdict ? buildAnchoredDefectSpecs(lines, ledger?.entries?.[sf.file], sf.hotspots) : [];
    return {
      file: sf.file,
      fixerActionClass: actionClass,
      ...(priorVerdict ? { priorAuditVerdict: priorVerdict, defectSpecs, tokenSavingDirective: lines.length > 180 ? 'Read/patch around defectSpecs resolvedLine windows instead of reading the entire file!' : undefined } : {}),
      lineCount: lines.length,
      ...(nearOrOverCap ? { complexityBudgetDirective: `File is ${lines.length}L (softCap=${softCap}, hardCap=${hardCap}): extract new guards/error states into helper hooks/sub-components!` } : {}),
      riskTier: sf.riskTier,
      surfacePolarity: sf.surfacePolarity,
      tags: sf.semanticSurfaceTags || [],
      hotspotCount: findings.length,
      findings
    };
  });

  const shardRelFiles = [...new Set([...(target.exclusiveWriteFiles || []), ...(target.readOnlyContextFiles || [])])];
  const rawIgnores = [...(profile?.ruleOverrides?.scopedIgnores || []), ...(Array.isArray(profile?.scopedIgnores) ? profile.scopedIgnores : [])];
  const shardScopedIgnores = rawIgnores.filter((ig) => {
    if (!ig) return false;
    const rule = typeof ig === 'object' ? (ig.rule || (Array.isArray(ig.rules) ? ig.rules[0] : '*')) : '*';
    return shardRelFiles.some((rel) => isScopedIgnored(rel, rule === '*' ? '__ANY__' : rule, [ig]));
  });
  const uxCmd = resolveCliCommand(absRoot, 'ux-scan.js');
  const verdictOut = `.ux/shard-verdicts-${target.shardId}.json`;
  const out = {
    ok: true,
    shardId: target.shardId,
    planSource: hasActivePinnedPlan ? 'pinned-shard-plan' : 'dynamic-unpinned',
    ...(pinnedPlan?.planId ? { planId: pinnedPlan.planId } : {}),
    sessionMode: pinnedPlan?.sessionMode || ledger?.activeSessionMode || null,
    auditDepth: target.auditDepth,
    writeMutex: 'exclusive-to-files',
    subagentVerificationBoundary: 'Run ONLY file-scoped --verify-fix <ownEditedFilesCsv> and --validate-verdicts <verdictOutputFile>; NEVER run repo-wide qualityGates or --verify-convergence inside a shard subagent!',
    verdictReturnSchema: SUBAGENT_VERDICT_SCHEMA_EXAMPLE,
    shardActionSummary: {
      mustFixConfirmedDefectFiles: richFiles.filter((f) => f.fixerActionClass === 'MUST_FIX_CONFIRMED_DEFECT').map((f) => f.file),
      triageAndFixHotspotFiles: richFiles.filter((f) => f.fixerActionClass === 'TRIAGE_AND_FIX_STATIC_HOTSPOTS').map((f) => f.file),
      readOnlySemanticCheckFiles: richFiles.filter((f) => f.fixerActionClass === 'READ_ONLY_SEMANTIC_CHECK').map((f) => f.file)
    },
    exclusiveWriteFiles: target.exclusiveWriteFiles,
    readOnlyContextFiles: target.readOnlyContextFiles,
    sharedWriteFiles: pinnedPlan?.sharedWriteFiles || detectSharedWriteResources(absRoot, profile?.sourceRoots),
    sharedWriteDescriptors: profile?.sharedWriteDescriptors || inspectSharedWriteDescriptors(absRoot, profile?.sourceRoots),
    verdictOutputFile: verdictOut,
    validateVerdictCommand: `${uxCmd} --validate-verdicts ${verdictOut}`,
    fileBackedHandoffContract: `MANDATORY: Write verdict JSON to ${verdictOut} AND run "${uxCmd} --validate-verdicts ${verdictOut}" (MUST exit 0 with "valid": true) BEFORE returning! Keep symmetric keys across ALL sibling locales.`,
    sharedWriteDelegationRule: 'NEVER write sharedWriteFiles (locales/*.json, locales/*.ts, tokens.ts) directly in a shard! Put sharedWriteProposals: [{ targetFile, entries: { "ns.key": "val" } }] inside .ux/shard-verdicts-<shardId>.json for ALL sibling locales.',
    ...(shardScopedIgnores.length > 0 ? { shardScopedIgnores } : {}),
    ...(nearCapFiles.length > 0 ? { shardComplexityBudgetRule: `SoftCap=${softCap}L / HardCap=${hardCap}L on [${nearCapFiles.join(', ')}]: extract new dirty-guards, async error UI, or sub-sections into pure helper hooks/sub-components.` } : {}),
    subagentPromptBrief: briefObj.text,
    files: richFiles,
    eofSentinel: 'SHARD_CONTEXT_COMPLETE'
  };
  if (Buffer.byteLength(JSON.stringify(out, null, 2), 'utf8') > 11200) {
    for (const rf of out.files) {
      if (Array.isArray(rf.findings)) rf.findings = rf.findings.slice(0, 6).map((fd) => ({ ...fd, codeContext: fd.codeContext.split('\n').slice(1, 6).join('\n') }));
    }
    out.compactWindowsAppliedFor12KbBudget = true;
  }
  return out;
}

export function buildInteractivePromptPlan(profileExists, profile, baselineStatus, auditLedger) {
  const resolved = {}, askNow = [];
  const prefMode = profile?.workflowPreferences?.defaultExecutionMode;
  if (prefMode === 'refactor' || prefMode === 'audit') resolved.executionMode = prefMode;
  else askNow.push('Q0_EXECUTION_MODE (ask ONLY if user prompt did not specify fixing vs read-only audit)');
  resolved.scanScope = auditLedger.verifiedUnchangedCount > 0
    ? `ledger-incremental-continuation (${auditLedger.verifiedUnchangedCount} verified unchanged skipped, ${auditLedger.pendingAuditCount} pending)`
    : 'full-3tier-risk-triaged';
  if (baselineStatus.exists || profileExists) {
    resolved.roleTouchPolarity = `locked (${profile?.themePolarity || 'light'}, touchExempt=${Boolean(profile?.desktopOnlyTouchExempt)})`;
    resolved.browserPolicy = profile?.browserVerificationPolicy || 'skip-by-default';
  } else {
    askNow.push('Q2_ROLE_TOUCH_PRESETS (first-time repo without .ux/env-profile.json or docs/ux-guidelines.md)');
    askNow.push('Q3_BASELINE_AND_BROWSER_BUDGET');
  }
  return { zeroRedundantQuestionRule: 'Ask ONLY items in questionsRequiredNow; NEVER re-ask resolvedFromState items!', resolvedFromState: resolved, questionsRequiredNow: askNow };
}

export function resolveScopedVerifyInputs(repoRoot, targetPath, profile, scopedCsv, scanOpts) {
  const scannedAll = walkUiFiles(repoRoot).map((f) => scanFile(f, repoRoot, profile, scanOpts));
  applyCrossFileEntityClustering(scannedAll, profile);
  let scopedScanned = scannedAll, hooks = scanUrlSyncHooks(repoRoot, profile.sourceRoots), scopedRelFilter = null;
  if (scopedCsv) {
    const scopeTargets = scopedCsv.split(',').map((s) => {
      const p1 = path.resolve(process.cwd(), s.trim());
      return fs.existsSync(p1) ? p1 : path.resolve(repoRoot, s.trim());
    });
    const allowedRelSet = new Set(), allowedDirPrefixes = [];
    for (const st of scopeTargets) {
      const rel = path.relative(repoRoot, st).replace(/\\/g, '/');
      if (fs.existsSync(st) && fs.statSync(st).isDirectory()) allowedDirPrefixes.push(rel ? `${rel}/` : '');
      else allowedRelSet.add(rel);
    }
    const inScope = (rel) => allowedRelSet.has(rel) || allowedDirPrefixes.some((pref) => !pref || rel.startsWith(pref));
    scopedScanned = scannedAll.filter((sf) => inScope(sf.file));
    hooks = hooks.filter((h) => inScope(h.split(':')[0]));
    scopedRelFilter = inScope;
  } else if (targetPath !== repoRoot) {
    const relPref = path.relative(repoRoot, targetPath).replace(/\\/g, '/');
    const inSubdir = (rel) => rel === relPref || rel.startsWith(`${relPref}/`);
    scopedScanned = scannedAll.filter((sf) => inSubdir(sf.file));
    hooks = hooks.filter((h) => inSubdir(h.split(':')[0]));
    scopedRelFilter = inSubdir;
  }
  return { scopedScanned, hooks, scopedRelFilter };
}

export function inspectProfileMigrationAlert(cfgPath, repoRoot) {
  if (!fs.existsSync(cfgPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const reasons = [];
    if ((raw.schemaVersion || 1) < CURRENT_SCHEMA_VERSION) reasons.push(`schemaVersion ${raw.schemaVersion || 1} -> ${CURRENT_SCHEMA_VERSION}`);
    if (raw.skillVersion !== SKILL_VERSION) reasons.push(`skillVersion ${raw.skillVersion || 'legacy'} -> ${SKILL_VERSION}`);
    if (Array.isArray(raw.qualityGates) && raw.qualityGates.some((g) => /^(?:bun|yarn)\s+--prefix\b|(?:^|\s)(?:--fix(?!-dry-run)|--write)\b/.test(g))) reasons.push('incompatible or mutating (--fix/--write) qualityGates');
    if ((fs.existsSync(path.join(repoRoot, 'bun.lock')) || fs.existsSync(path.join(repoRoot, 'bun.lockb'))) && raw.packageManager && raw.packageManager !== 'bun') reasons.push(`misdetected packageManager (${raw.packageManager} -> bun)`);
    if (!raw.browserHarness || !raw.workflowPreferences || !raw.techStack?.uiStylingSystem) reasons.push('missing v9.1+ browserHarness/workflowPreferences/uiStylingSystem fields');
    if (fs.existsSync(path.join(repoRoot, 'tsconfig.json')) && !(raw.qualityGates || []).some((g) => /\b(?:typecheck|type-check|tsc)\b/.test(g))) reasons.push('missing tsc --noEmit qualityGate for TypeScript repo');
    if (reasons.length === 0) return null;
    const uxCmd = resolveCliCommand(repoRoot, 'ux-scan.js');
    return {
      outdatedProfilePath: path.relative(repoRoot, cfgPath).replace(/\\/g, '/'), reasons, upgradeCommand: `${uxCmd} --sync-profile`,
      notice: 'Existing .ux/env-profile.json uses an older schema; run --sync-profile to merge new fields while preserving ruleOverrides & projectConventions.'
    };
  } catch { return null; }
}
