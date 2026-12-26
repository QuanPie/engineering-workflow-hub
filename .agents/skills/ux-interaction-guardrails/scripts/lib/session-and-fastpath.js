import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolveCliCommand } from './catalog.js';
import { walkUiFiles, isTargetUiFile } from './fs-and-baseline.js';
import { scanUrlSyncHooks, inferRecommendedFormSmokeRoutes } from './baseline-and-route-hooks.js';
import { buildUrlHookPseudoScannedFiles } from './line-and-surface-probes.js';
import { loadProjectCssVarColors } from './color-contrast.js';
import { scanFile } from './file-scanner.js';
import { applyCrossFileEntityClustering } from './entity-cluster.js';
import { buildDisjointShards } from './shard-formatter.js';
import { detectSharedWriteResources } from './shared-write-and-schema.js';
import { buildReadyFixerDispatchPrompts, checkLocaleKeySymmetry } from './locale-symmetry-and-prompts.js';
import { listCurrentGitDirtyRelPaths } from './session-diff-and-directives.js';
import { savePinnedShardPlan, loadPinnedShardPlan, captureQualityGateBaseline } from './gate-and-verdict-ops.js';
import { loadAuditLedger, saveAuditLedger, hashFileShort, applyLedgerToScannedFiles, applyRuleDispositionSuppressions, isResolvedStatus, computeShardPlanId } from './audit-ledger.js';

function resolveGitHeadBlobShortHash(absRoot, rel) {
  try {
    const blob = execFileSync('git', ['show', `HEAD:${rel}`], { cwd: absRoot, encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] });
    return crypto.createHash('sha1').update(blob).digest('hex').slice(0, 12);
  } catch {
    return null;
  }
}

export function runExtendSession(repoRoot, profile, csvFiles, options = {}) {
  const absRoot = path.resolve(repoRoot);
  const reason = String(options.reason || 'Out-of-shard regression or cross-component dependency fix').trim();
  const targetShardId = String(options.shardId || 'shard-ext-regression').trim();
  const rawFiles = String(csvFiles || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (rawFiles.length === 0) return { ok: false, error: 'Provide comma-separated file paths to --extend-session <files>.' };

  const resolvedRels = [], missingFiles = [];
  for (const raw of rawFiles) {
    const p1 = path.resolve(process.cwd(), raw);
    const absF = fs.existsSync(p1) ? p1 : path.resolve(absRoot, raw);
    if (!fs.existsSync(absF) || !fs.statSync(absF).isFile()) { missingFiles.push(raw); continue; }
    resolvedRels.push(path.relative(absRoot, absF).replace(/\\/g, '/'));
  }
  if (missingFiles.length > 0) return { ok: false, error: `Files not found on disk: ${missingFiles.join(', ')}`, missingFiles };

  const ledger = loadAuditLedger(absRoot);
  if (!ledger.sessionBaselineHashes || typeof ledger.sessionBaselineHashes !== 'object') ledger.sessionBaselineHashes = {};
  for (const rel of resolvedRels) {
    if (!ledger.sessionBaselineHashes[rel]) {
      const headHash = resolveGitHeadBlobShortHash(absRoot, rel);
      ledger.sessionBaselineHashes[rel] = headHash || hashFileShort(path.join(absRoot, rel));
    }
  }
  saveAuditLedger(absRoot, ledger);

  const plan = loadPinnedShardPlan(absRoot) || {
    createdAt: new Date().toISOString(),
    shardCount: 0,
    sharedWriteFiles: detectSharedWriteResources(absRoot, profile?.sourceRoots),
    shards: {}
  };
  if (!plan.shards[targetShardId]) {
    plan.shards[targetShardId] = {
      shardId: targetShardId,
      executionOrder: 'regression-extension',
      auditDepth: 'deep-r1-r6',
      exclusiveWriteFiles: [],
      readOnlyContextFiles: []
    };
  }
  const existingSet = new Set(plan.shards[targetShardId].exclusiveWriteFiles || []);
  const newlyAdded = [];
  for (const rel of resolvedRels) {
    if (!existingSet.has(rel)) { existingSet.add(rel); newlyAdded.push(rel); }
  }
  plan.shards[targetShardId].exclusiveWriteFiles = [...existingSet];
  plan.shardCount = Object.keys(plan.shards).length;
  plan.planId = computeShardPlanId(plan.shards, plan.sessionMode || ledger.activeSessionMode || 'refactor');
  plan.sessionExtensions = [...(Array.isArray(plan.sessionExtensions) ? plan.sessionExtensions : []), {
    shardId: targetShardId,
    files: resolvedRels,
    newlyAdded,
    reason,
    extendedAt: new Date().toISOString()
  }];
  const planPath = path.join(absRoot, '.ux', 'shard-plan.json');
  fs.mkdirSync(path.dirname(planPath), { recursive: true });
  fs.writeFileSync(planPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');

  const cssVars = loadProjectCssVarColors(absRoot, profile?.sourceRoots);
  const scannedExt = resolvedRels
    .map((rel) => path.join(absRoot, rel))
    .filter((absF) => isTargetUiFile(absF))
    .map((absF) => scanFile(absF, absRoot, profile || {}, { cssVars }));
  applyRuleDispositionSuppressions(scannedExt, ledger, false);
  const uxCmd = resolveCliCommand(absRoot, 'ux-scan.js');
  return {
    ok: true,
    shardId: targetShardId,
    reason,
    extendedFiles: resolvedRels,
    newlyAddedToShardPlan: newlyAdded,
    planId: plan.planId,
    pinnedShardPlanPath: planPath,
    hotspotsByFile: scannedExt.map((s) => ({ file: s.file, hotspotCount: s.hotspots.length, rules: [...new Set(s.hotspots.map((h) => h.rule))] })),
    verifyFixCommand: `${uxCmd} --verify-fix ${resolvedRels.join(',')}`,
    includedInJudgeAndConvergence: true
  };
}

export function runSwitchMode(repoRoot, cfgPath, profile, rawTargetMode) {
  const absRoot = path.resolve(repoRoot);
  const norm = String(rawTargetMode || '').trim().toLowerCase();
  const targetMode = (norm === 'refactor' || norm === 'mode-a' || norm === 'a') ? 'refactor' : ((norm === 'audit' || norm === 'mode-b' || norm === 'b') ? 'audit' : null);
  if (!targetMode) return { ok: false, error: 'Use --switch-mode refactor (Mode A) or --switch-mode audit (Mode B).' };

  const ledger = loadAuditLedger(absRoot);
  const allUi = walkUiFiles(absRoot);
  const hooks = scanUrlSyncHooks(absRoot, profile?.sourceRoots);
  if (!ledger.sessionBaselineHashes || Object.keys(ledger.sessionBaselineHashes).length === 0) {
    ledger.sessionBaselineHashes = {};
    ledger.preExistingGitDirtyFiles = listCurrentGitDirtyRelPaths(absRoot);
    for (const f of allUi) ledger.sessionBaselineHashes[path.relative(absRoot, f).replace(/\\/g, '/')] = hashFileShort(f);
    for (const h of hooks) {
      const hRel = h.split(':')[0], full = path.join(absRoot, hRel);
      if (!ledger.sessionBaselineHashes[hRel] && fs.existsSync(full)) ledger.sessionBaselineHashes[hRel] = hashFileShort(full);
    }
  }
  if (!ledger.localeSymmetryBaseline) {
    const swFiles = detectSharedWriteResources(absRoot, profile?.sourceRoots);
    const initSym = checkLocaleKeySymmetry(absRoot, swFiles, { strictPreexistingLocales: true });
    ledger.localeSymmetryBaseline = Object.fromEntries(initSym.asymmetricFiles.map((a) => [a.localeFile, a.missingKeys]));
  }
  if (targetMode === 'refactor' && !ledger.qualityGateBaseline && Array.isArray(profile?.qualityGates) && profile.qualityGates.length > 0) {
    ledger.qualityGateBaseline = captureQualityGateBaseline(absRoot, profile);
  }

  const cssVars = loadProjectCssVarColors(absRoot, profile?.sourceRoots);
  const scanned = allUi.map((f) => scanFile(f, absRoot, profile || {}, { cssVars }));
  applyCrossFileEntityClustering(scanned, profile);
  scanned.push(...buildUrlHookPseudoScannedFiles(hooks, scanned, absRoot, profile));
  applyLedgerToScannedFiles(scanned, hooks, absRoot, ledger, {});

  const confirmedDefectQueue = [];
  let preservedResolvedCount = 0;
  for (const sf of scanned) {
    const ent = ledger.entries?.[sf.file];
    if (ent && ent.status === 'OPEN_ISSUES') {
      sf.needsShardDispatch = true;
      sf.dispatchReason = 'mode-b-confirmed-defect';
      confirmedDefectQueue.push({ file: sf.file, fixerActionClass: sf.fixerActionClass, priorAuditVerdict: sf.priorAuditVerdict || null, staticHotspotCount: sf.hotspots.length });
    } else if (ent && ent.fileHash === sf.fileHash && isResolvedStatus(ent.status) && !sf.needsShardDispatch) {
      preservedResolvedCount += 1;
    }
  }

  // [#11] In Mode A refactor after Mode B audit, prune 100% of clean READ_ONLY_SEMANTIC_CHECK files so Fixer shards ONLY contain actionable files!
  const actionableForShards = targetMode === 'refactor' ? scanned.filter((sf) => sf.needsShardDispatch) : scanned;
  const shards = buildDisjointShards(actionableForShards, profile?.shardMaxFiles || 5, false, false, { repoRoot: absRoot });
  const scannedMap = new Map(scanned.map((s) => [s.file, s]));
  const fixerDispatches = targetMode === 'refactor' ? buildReadyFixerDispatchPrompts(absRoot, shards, scannedMap, ledger) : [];
  const sharedWriteFiles = detectSharedWriteResources(absRoot, profile?.sourceRoots);
  const pinnedPlanPath = savePinnedShardPlan(absRoot, shards, sharedWriteFiles, targetMode);
  const savedPlan = loadPinnedShardPlan(absRoot);
  ledger.activeSessionMode = targetMode;
  ledger.modeSwitchedAt = new Date().toISOString();
  saveAuditLedger(absRoot, ledger);

  if (profile) {
    profile.workflowPreferences = { ...(profile.workflowPreferences || {}), defaultExecutionMode: targetMode, activeSessionMode: targetMode };
    try {
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      fs.writeFileSync(cfgPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
    } catch {}
  }

  return {
    ok: true,
    switchedTo: targetMode,
    preservedResolvedCount,
    confirmedDefectTargetCount: confirmedDefectQueue.length,
    confirmedDefectQueue,
    planId: savedPlan?.planId || null,
    pinnedShardPlanPath: pinnedPlanPath,
    pinnedShardCount: shards.length,
    shards: shards.map((s) => ({ shardId: s.shardId, executionOrder: s.executionOrder, files: s.exclusiveWriteFiles || s.files })),
    ...(fixerDispatches.length > 0 ? { fixerDispatches } : {})
  };
}

export function buildProportionalBrowserPlan({ profile, scanned, repoRoot, formsAndDirtyCandidates, shards, hasProgrammaticTouchRisk, r6DegradedToDom, staticCoveragePct, liveResizeEligible, crossRouteParityEligible, entityClusterCount }) {
  const smokeRoutes = inferRecommendedFormSmokeRoutes(scanned, repoRoot, formsAndDirtyCandidates);
  const queuedFiles = shards.reduce((n, sh) => n + (sh.files?.length || 0), 0);
  const customActor = profile?.browserHarness?.customActor || null;
  const isSpotCheck = queuedFiles <= 3 && smokeRoutes.length <= 2;
  const recommendedTopology = customActor
    ? 'project-custom-browser-harness'
    : (isSpotCheck ? 'single-spot-check-subagent' : 'two-tier-parallel');
  const allowedExecutionActors = [
    ...(customActor?.name ? [customActor.name] : []),
    'ux-browser-check-subagent',
    'project-declared-browser-agent'
  ];
  return {
    optInRequired: true,
    defaultPolicy: profile.browserVerificationPolicy || 'skip-by-default',
    step1RecommendedHighlight: Boolean(hasProgrammaticTouchRisk || r6DegradedToDom || staticCoveragePct < 80),
    r6DomMandatoryForVisualCompliance: r6DegradedToDom,
    executionActor: customActor?.name ? `custom-harness:${customActor.name}` : (isSpotCheck ? 'single-spot-check-subagent' : 'parallel-subagents-only'),
    allowedExecutionActors,
    recommendedTopology,
    forbidMainAgentExecution: true,
    isolateOutputFlag: '--shard-id <b-shard-k>',
    browserHarness: profile.browserHarness || null,
    recommendedFormSmokeRoutes: smokeRoutes,
    dispatchTopology: isSpotCheck
      ? {
          singleSpotCheckSubagent: customActor?.name
            ? `Delegate 1 spot-check pass to project harness "${customActor.name}" (${customActor.commandHint || smokeRoutes.join(',')}) and record browserEvidence in --verdicts-file.`
            : `1 single subagent (${profile?.browserHarness?.standardSubagentCommand || 'ux-browser-check.js --discover-url --shard-id b-spot-1'}) covering ${smokeRoutes.join(',') || '/'} (no multi-shard overhead needed for <=3 files / <=2 routes).`
        }
      : {
          parallelDomAndFormShards: '2-3 concurrent subagents (--dom-only --skip-resize --skip-jank) for DOM, contrast, route parity & --smoke-forms',
          soloResizeAndJankShard: '1 dedicated solo subagent (no --skip-resize, 0 sibling Chrome contention) for authoritative 3-viewport live-resize & LongTask jank'
        },
    whenSkippedCapabilityTag: 'STATIC_ONLY',
    eligible: Boolean(liveResizeEligible || crossRouteParityEligible || hasProgrammaticTouchRisk || r6DegradedToDom),
    liveResizeCandidate: liveResizeEligible,
    formBehavioralRiskCandidate: hasProgrammaticTouchRisk,
    crossRouteEntityParityCandidate: crossRouteParityEligible,
    entityClusterCount
  };
}
