import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, resolveCliCommand, verifyPrescribedFixApplied } from './catalog.js';
import { walkUiFiles, isTargetUiFile } from './fs-and-baseline.js';
import { scanUrlSyncHooks } from './baseline-and-route-hooks.js';
import { buildUrlHookPseudoScannedFiles } from './line-and-surface-probes.js';
import { loadProjectCssVarColors } from './color-contrast.js';
import { scanFile } from './file-scanner.js';
import { applyCrossFileEntityClustering } from './entity-cluster.js';
import { buildDisjointShards } from './shard-formatter.js';
import { deduplicateVerdictItems, savePinnedShardPlan, loadPinnedShardPlan, captureQualityGateBaseline, resolveAutoBackfilledGates } from './gate-and-verdict-ops.js';
import {
  loadAuditLedger, saveAuditLedger, hashFileShort, isExceptionLikeStatus, applyLedgerToScannedFiles,
  markFilesInLedger, applyRuleDispositionSuppressions, runMigrateLedger, stampMergedSharedFilesInLedger
} from './audit-ledger.js';
export { runMigrateLedger };
import { extractVerdictArray, validateVerdictPayloadSchema, normalizeVerdictPayloadAliases, detectSharedWriteResources, applySharedWriteProposals } from './shared-write-and-schema.js';
import { expandVerdictFileInputs, checkLocaleKeySymmetry } from './locale-symmetry-and-prompts.js';
import { listCurrentGitDirtyRelPaths, inspectSessionSideEffectsAndDirectives } from './session-diff-and-directives.js';

export function runStartSession(repoRoot, profile = null, options = {}) {
  const absRoot = path.resolve(repoRoot);
  const ledger = loadAuditLedger(absRoot);
  const allUi = walkUiFiles(absRoot);
  const hashes = {};
  for (const f of allUi) hashes[path.relative(absRoot, f).replace(/\\/g, '/')] = hashFileShort(f);
  const hooks = scanUrlSyncHooks(absRoot, profile?.sourceRoots);
  for (const hookStr of hooks) {
    const hookRel = hookStr.split(':')[0], full = path.join(absRoot, hookRel);
    if (!hashes[hookRel] && fs.existsSync(full) && fs.statSync(full).isFile()) hashes[hookRel] = hashFileShort(full);
  }
  for (const rel of Object.keys(ledger.entries || {})) {
    const full = path.join(absRoot, rel);
    if (!hashes[rel] && fs.existsSync(full) && fs.statSync(full).isFile()) hashes[rel] = hashFileShort(full);
  }
  ledger.sessionBaselineHashes = hashes;
  ledger.preExistingGitDirtyFiles = listCurrentGitDirtyRelPaths(absRoot);
  ledger.sessionStartedAt = new Date().toISOString();
  for (const entry of Object.values(ledger.entries)) delete entry.modifiedInSession;

  const sharedWriteFiles = detectSharedWriteResources(absRoot, profile?.sourceRoots);
  const initSym = checkLocaleKeySymmetry(absRoot, sharedWriteFiles, { strictPreexistingLocales: true });
  ledger.localeSymmetryBaseline = Object.fromEntries(initSym.asymmetricFiles.map((a) => [a.localeFile, a.missingKeys]));

  const { gates, autoBackfilledGates } = resolveAutoBackfilledGates(absRoot, profile);
  if (!options.skipGateBaseline && gates.length > 0) {
    ledger.qualityGateBaseline = captureQualityGateBaseline(absRoot, profile, { timeoutMs: options.gateTimeoutMs });
  }

  const cssVars = loadProjectCssVarColors(absRoot, profile?.sourceRoots);
  const scanned = allUi.map((f) => scanFile(f, absRoot, profile || {}, { cssVars }));
  applyCrossFileEntityClustering(scanned, profile);
  scanned.push(...buildUrlHookPseudoScannedFiles(hooks, scanned, absRoot, profile));
  applyLedgerToScannedFiles(scanned, hooks, absRoot, ledger, {});
  const shards = buildDisjointShards(scanned, profile?.shardMaxFiles || 5, false, false, { repoRoot: absRoot });
  const sessionMode = ledger.activeSessionMode || profile?.workflowPreferences?.defaultExecutionMode || null;
  const pinnedPlanPath = savePinnedShardPlan(absRoot, shards, sharedWriteFiles, sessionMode);
  const savedPlan = loadPinnedShardPlan(absRoot);
  const savedPath = saveAuditLedger(absRoot, ledger);
  return {
    ok: true, savedLedgerPath: savedPath, planId: savedPlan?.planId || null, pinnedShardPlanPath: pinnedPlanPath,
    pinnedShardCount: shards.length, sharedWriteFiles, baselineFilesSnapshotted: Object.keys(hashes).length,
    preExistingGitDirtyCount: ledger.preExistingGitDirtyFiles.length,
    ...(autoBackfilledGates.length > 0 ? { autoBackfilledGates } : {}),
    gateBaselineCaptured: Boolean(ledger.qualityGateBaseline), sessionStartedAt: ledger.sessionStartedAt
  };
}

export function runMergeSharedWrites(repoRoot, profile, rawArg = 'auto', options = {}) {
  let batch = [];
  try { batch = expandVerdictFileInputs(repoRoot, rawArg || 'auto', /^(?:shard-verdicts-.*|shared-writes.*|verdicts.*)\.json$/i); }
  catch (e) { return { ok: false, errorCode: 'SHARED_WRITE_INPUT_ERROR', error: e.message }; }
  const proposals = [];
  for (const { payload: pl } of batch) {
    normalizeVerdictPayloadAliases(pl);
    if (Array.isArray(pl)) pl.forEach((el) => { if (el?.targetFile && el.entries) proposals.push(el); else if (Array.isArray(el?.sharedWriteProposals)) proposals.push(...el.sharedWriteProposals); });
    else if (pl && typeof pl === 'object') {
      if (pl.targetFile && pl.entries) proposals.push(pl);
      if (Array.isArray(pl.sharedWriteProposals)) proposals.push(...pl.sharedWriteProposals);
      extractVerdictArray(pl).forEach((v) => { if (Array.isArray(v?.sharedWriteProposals)) proposals.push(...v.sharedWriteProposals); });
    }
  }
  const check = validateVerdictPayloadSchema({ sharedWriteProposals: proposals, aborted: proposals.length === 0 }, repoRoot);
  if (!check.valid) return { ok: false, ...check };
  const sharedWriteReport = applySharedWriteProposals(repoRoot, proposals, { dryRun: Boolean(options.dryRun) });
  if (sharedWriteReport.keyConflicts.length > 0) return { ok: false, errorCode: 'SHARED_WRITE_KEY_CONFLICT', sharedWriteReport };
  if (sharedWriteReport.duplicateKeyErrors?.length > 0) return { ok: false, errorCode: 'SHARED_WRITE_DUPLICATE_KEYS', sharedWriteReport };
  if (!options.dryRun) stampMergedSharedFilesInLedger(repoRoot, sharedWriteReport.appliedFiles);
  const ledger = loadAuditLedger(repoRoot);
  const localeSymmetry = checkLocaleKeySymmetry(repoRoot, detectSharedWriteResources(repoRoot, profile?.sourceRoots), { ledger, strictPreexistingLocales: options.strictPreexistingLocales });
  if (!localeSymmetry.symmetric && !options.allowAsymmetric) {
    process.stderr.write(`[UX-SHARED-WRITE ASYMMETRY] ${JSON.stringify(localeSymmetry.asymmetricFiles)}\n`);
    return { ok: false, errorCode: 'LOCALE_KEY_ASYMMETRY_DETECTED', proposalCount: proposals.length, sharedWriteReport, localeSymmetry };
  }
  return { ok: true, sourceFilesRead: batch.map((b) => b.label), proposalCount: proposals.length, sharedWriteReport, localeSymmetry };
}

export function runApplyVerdicts(repoRoot, profile, rawArg) {
  let loadedBatch = [];
  try { loadedBatch = expandVerdictFileInputs(repoRoot, rawArg); }
  catch (e) { return { ok: false, errorCode: 'VERDICT_FILE_LOAD_ERROR', error: `Invalid JSON or missing file in --verdicts-file: ${e.message}` }; }
  if (loadedBatch.length === 0) return { ok: false, errorCode: 'NO_VERDICT_FILES_MATCHED', error: `No verdict files matched "${Array.isArray(rawArg) ? rawArg.join(',') : rawArg}".` };
  for (const b of loadedBatch) {
    normalizeVerdictPayloadAliases(b.payload);
    const indCheck = validateVerdictPayloadSchema(b.payload, repoRoot);
    if (!indCheck.valid) {
      process.stderr.write(`[UX-VERDICT SCHEMA REJECTED in ${b.label}] ${indCheck.schemaErrors.join(' ; ')}\n`);
      return { ok: false, failedFile: b.label, ...indCheck };
    }
  }
  const combJudge = loadedBatch.flatMap((b) => Array.isArray(b.payload?.judgePassFiles) ? b.payload.judgePassFiles : []);
  const payload = loadedBatch.length === 1 ? loadedBatch[0].payload : {
    verdicts: loadedBatch.flatMap((b) => extractVerdictArray(b.payload)),
    sharedWriteProposals: loadedBatch.flatMap((b) => Array.isArray(b.payload?.sharedWriteProposals) ? b.payload.sharedWriteProposals : []),
    prescribedFixes: loadedBatch.flatMap((b) => Array.isArray(b.payload?.prescribedFixes) ? b.payload.prescribedFixes : []),
    ...(combJudge.length > 0 ? { judgePassFiles: combJudge, judgeNotes: loadedBatch.map((b) => b.payload?.judgeNotes || '').filter(Boolean).join(' ; ') } : {}),
    ...(loadedBatch.some((b) => b.payload?.browserEvidence) ? { browserEvidence: loadedBatch.map((b) => b.payload?.browserEvidence).find(Boolean) } : {})
  };

  const allSharedProposals = [
    ...(Array.isArray(payload?.sharedWriteProposals) ? payload.sharedWriteProposals : []),
    ...(extractVerdictArray(payload).flatMap((it) => Array.isArray(it?.sharedWriteProposals) ? it.sharedWriteProposals : []))
  ];
  const sharedWriteReport = applySharedWriteProposals(repoRoot, allSharedProposals);
  if (sharedWriteReport.keyConflicts.length > 0 || sharedWriteReport.duplicateKeyErrors?.length > 0) {
    return { ok: false, errorCode: sharedWriteReport.keyConflicts.length > 0 ? 'SHARED_WRITE_KEY_CONFLICT' : 'SHARED_WRITE_DUPLICATE_KEYS', sharedWriteReport };
  }
  stampMergedSharedFilesInLedger(repoRoot, sharedWriteReport.appliedFiles);
  const ledgerNow = loadAuditLedger(repoRoot);
  const localeSymmetry = sharedWriteReport.appliedFiles.length > 0
    ? checkLocaleKeySymmetry(repoRoot, detectSharedWriteResources(repoRoot, profile?.sourceRoots), { ledger: ledgerNow })
    : { symmetric: true, asymmetricFiles: [] };

  const items = [...extractVerdictArray(payload)];
  const topBrowserEv = (payload?.browserEvidence && typeof payload.browserEvidence === 'object') ? payload.browserEvidence : null;
  for (const pf of (Array.isArray(payload?.prescribedFixes) ? payload.prescribedFixes : [])) {
    if (pf?.file) items.push({ file: pf.file, status: 'JUDGE_FAIL', notes: pf.rationale || 'Final Judge prescribed targeted fix', prescribedFix: pf });
  }
  const topJudgeFiles = Array.isArray(payload?.judgePassFiles) ? payload.judgePassFiles : (payload?.actor === 'final-judge' && Array.isArray(payload?.files) ? payload.files : []);
  for (const jf of topJudgeFiles) items.push({ file: jf, status: 'JUDGE_PASS', notes: payload?.judgeNotes || payload?.notes || 'Final Judge verified diff against R1-R6' });
  if (items.length === 0 && sharedWriteReport.appliedFileCount === 0 && !topBrowserEv && !loadedBatch.every((b) => b.payload?.aborted)) {
    return { ok: false, errorCode: 'EMPTY_VERDICT_BATCH', error: 'Provide non-empty verdicts, judgePassFiles, prescribedFixes, or sharedWriteProposals.' };
  }
  if (items.length === 0 && topBrowserEv?.passed) {
    ledgerNow.lastBrowserVerification = { ...topBrowserEv, verifiedAt: new Date().toISOString() };
    saveAuditLedger(repoRoot, ledgerNow);
    return { ok: true, filesIngested: loadedBatch.map((b) => b.label), recordedCount: 0, recorded: [], browserEvidenceRecorded: true, rejected: [] };
  }

  const absRoot = path.resolve(repoRoot);
  const normalizedInput = items.map((it) => (payload?.actor === 'final-judge' && it && typeof it === 'object' ? { ...it, actor: 'final-judge' } : it));
  const { mergedItems, deduplicatedConflicts } = deduplicateVerdictItems(normalizedInput, absRoot);
  const cssVars = loadProjectCssVarColors(absRoot, profile.sourceRoots);
  const scannedAll = walkUiFiles(absRoot).map((f) => scanFile(f, absRoot, profile, { cssVars }));
  applyCrossFileEntityClustering(scannedAll, profile);
  const precomputedHotspotMap = new Map(scannedAll.map((sf) => [sf.file, sf.hotspots]));
  const allRecorded = [], allRejected = [];
  for (const it of mergedItems) {
    let dispType = null, mapStatus = 'PASS';
    if (it.status === 'OPEN_ISSUES') mapStatus = 'OPEN_ISSUES';
    else if (it.status === 'FALSE_POSITIVE') dispType = 'false-positive';
    else if (it.status === 'ARCH_EXCEPTION') dispType = 'architectural-exception';
    else if (it.status === 'DEFERRED') dispType = 'deferred-debt';
    const res = markFilesInLedger(repoRoot, profile, it.file, mapStatus, {
      actor: it.actor, isJudgeSignoff: it.isJudgeSignoff, rulesFixed: it.rulesFixed, notes: it.notes,
      dispositionType: dispType, dispositionReason: it.dispositionReason, disposedRules: it.disposedRules,
      hotspotDispositions: it.hotspotDispositions, prescribedFix: it.prescribedFix, browserEvidence: it.browserEvidence || topBrowserEv,
      clearJudgeSignoff: Boolean(it.clearJudgeSignoff), markModified: it.modified, precomputedHotspotMap
    });
    allRecorded.push(...(res.recorded || []));
    allRejected.push(...(res.rejected || []));
  }
  return {
    ok: allRejected.length === 0,
    filesIngestedCount: loadedBatch.length,
    filesIngested: loadedBatch.map((b) => b.label),
    recordedCount: [...new Set(allRecorded)].length,
    recorded: [...new Set(allRecorded)],
    ...(sharedWriteReport.appliedFileCount > 0 || sharedWriteReport.deduplicatedKeyCount > 0 ? { sharedWriteReport } : {}),
    ...(!localeSymmetry.symmetric ? { localeSymmetryWarning: localeSymmetry } : {}),
    ...(deduplicatedConflicts.length > 0 ? { deduplicatedConflictCount: deduplicatedConflicts.length, deduplicatedConflicts } : {}),
    rejected: allRejected
  };
}

export function runVerifyFix(repoRoot, profile, csvFiles, options = {}) {
  const absRoot = path.resolve(repoRoot);
  const ledger = loadAuditLedger(absRoot);
  const cssVars = loadProjectCssVarColors(absRoot, profile.sourceRoots);
  const targets = String(csvFiles || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const p1 = path.resolve(process.cwd(), s);
    return fs.existsSync(p1) ? p1 : path.resolve(absRoot, s);
  }).filter((f) => fs.existsSync(f) && isTargetUiFile(f));
  const scanned = targets.map((f) => scanFile(f, absRoot, profile, { cssVars }));
  applyRuleDispositionSuppressions(scanned, ledger, false, true);
  const remaining = [], fastPathJudgeApprovedFiles = [], fastPathEvaluations = [];
  let touchesBehavioralOrCssInJs = !profile?.uiLibraries?.includes('tailwindcss'), usedPrescribedTargetScope = false, ledgerMutated = false;
  const hasBrowserEv = Boolean(ledger.lastBrowserVerification?.passed);
  const nowIso = new Date().toISOString();

  for (const sf of scanned) {
    const ent = ledger.entries?.[sf.file];
    const absF = path.join(absRoot, sf.file), curHash = hashFileShort(absF);
    let blocking = sf.hotspots.filter((h) => h.severity !== 'low');
    if (ent?.prescribedFix || options.prescribedOnly) {
      usedPrescribedTargetScope = true;
      const pfCheck = ent?.prescribedFix ? verifyPrescribedFixApplied(absF, curHash, ent.prescribedFix, blocking, hasBrowserEv) : { eligible: blocking.length === 0 };
      fastPathEvaluations.push({ file: sf.file, ...pfCheck });
      if (pfCheck.eligible) {
        blocking = [];
        if (ent?.prescribedFix) {
          ent.fileHash = curHash; ent.status = 'PASS'; ent.rubricVersion = CATALOG.rubricVersion; ent.actor = 'prescribed-fix-verify';
          ent.modifiedInSession = true; ent.judgeHash = curHash; ent.judgeAutoApprovedBy = 'prescribed-fix-fast-path';
          ent.judgeNotes = `[JUDGE_FAST_PATH|prescribedFix] ${pfCheck.rationale}`; ent.judgeVerifiedAt = nowIso; ent.updatedAt = nowIso;
          delete ent.prescribedFix; delete ent.confirmedDefects;
          fastPathJudgeApprovedFiles.push(sf.file);
          ledgerMutated = true;
        }
      }
    } else if (ent && isExceptionLikeStatus(ent.status) && !ent.hasScopedDispositions) blocking = [];
    if (blocking.length > 0) remaining.push({ file: sf.file, blockingHotspots: blocking.map((b) => ({ lines: b.lines, anchor: b.anchor, rule: b.rule, fixHint: b.fixHint })) });
    const tags = new Set(sf.semanticSurfaceTags || []);
    if (tags.has('form-surface') || tags.has('tab-switcher') || sf.programmaticTouchRisk) touchesBehavioralOrCssInJs = true;
  }
  if (ledgerMutated) saveAuditLedger(absRoot, ledger);
  const sideEffects = inspectSessionSideEffectsAndDirectives(absRoot, ledger, loadPinnedShardPlan(absRoot), { onlyFiles: scanned.map((s) => s.file) });
  return {
    staticFixClean: remaining.length === 0 && sideEffects.directiveTamperFindings.length === 0,
    verificationScope: usedPrescribedTargetScope ? 'prescribed-fix-target' : 'file-with-dispositions-suppressed',
    filesChecked: scanned.map((s) => s.file), remainingBlockingFiles: remaining,
    ...(fastPathJudgeApprovedFiles.length > 0 ? { fastPathJudgeApprovedFiles } : {}),
    ...(fastPathEvaluations.length > 0 ? { fastPathEvaluations } : {}),
    ...(sideEffects.directiveTamperFindings.length > 0 ? { directiveTamperFindings: sideEffects.directiveTamperFindings } : {}),
    behavioralBrowserReverifyRecommended: touchesBehavioralOrCssInJs,
    ...(touchesBehavioralOrCssInJs ? { subagentSmokeCommand: profile?.browserHarness?.standardSubagentCommand || `${resolveCliCommand(absRoot, 'ux-browser-check.js')} --discover-url --shard-id verify-fix --routes / --smoke-forms` } : {})
  };
}

export function runLeadFix(repoRoot, profile, csvFiles, notes = '') {
  const absRoot = path.resolve(repoRoot);
  const res = markFilesInLedger(absRoot, profile, csvFiles, 'PASS', { actor: 'lead-direct', notes: notes || 'Lead direct targeted fix verified clean', markModified: true });
  return { ok: res.ok, actor: 'lead-direct', leadWriteMutexExempt: true, ...res };
}
