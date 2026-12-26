import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, SKILL_VERSION, CURRENT_SCHEMA_VERSION } from './catalog.js';
import { readJsonSafe, isTargetUiFile, walkUiFiles, inspectBaselineGuidelines, syncBaselineHeaderVersionIfSafe } from './fs-and-baseline.js';
import { computeConfigFingerprint } from './repo-discovery.js';
import { probeEnvironment } from './env-probe.js';
import { scanFile } from './file-scanner.js';
import { applyCrossFileEntityClustering } from './entity-cluster.js';
import { loadProjectCssVarColors } from './color-contrast.js';
import {
  isResolvedStatus,
  isExceptionLikeStatus,
  formatCanonicalLedgerNote,
  extractInheritedRuleDispositions,
  normalizeHotspotDispositions,
  countStandaloneSnippetOccurrences,
  verifyPrescribedFixApplied
} from './catalog.js';
import { hashFileShort, loadAuditLedger, saveAuditLedger } from './ledger-io-and-triage.js';

export { RESOLVED_DISPOSITIONS, isResolvedStatus, isExceptionLikeStatus, formatCanonicalLedgerNote, extractInheritedRuleDispositions, applyRuleDispositionSuppressions } from './catalog.js';
export * from './ledger-io-and-triage.js';

export function markFilesInLedger(repoRoot, profile, csvFiles, status, options = {}) {
  const absRoot = path.resolve(repoRoot);
  const actor = options.actor || (options.isJudgeSignoff ? 'final-judge' : 'shard-cli');
  const rulesFixed = Array.isArray(options.rulesFixed) ? options.rulesFixed : [];
  const rawNotes = String(options.notes || '');
  const dispositionType = options.dispositionType || null;
  const dispositionReason = String(options.dispositionReason ?? options.allowException ?? '').trim();
  const isJudgeSignoff = Boolean(options.isJudgeSignoff);
  const rawList = String(csvFiles || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (rawList.length === 0) return { ok: false, error: 'Provide explicit comma-separated file paths.' };
  if ((dispositionType || options.allowException !== undefined) && dispositionReason.length < 10) {
    const err = `${dispositionType || '--allow-exception'} requires a concrete justification (>= 12 chars).`;
    process.stderr.write(`[UX-LEDGER REJECTED] ${err}\n`);
    return { ok: false, error: err };
  }

  const hotspotMap = options.precomputedHotspotMap || new Map();
  if (status === 'PASS' && !options.precomputedHotspotMap) {
    const cssVars = loadProjectCssVarColors(absRoot, profile.sourceRoots);
    const scannedAll = walkUiFiles(absRoot).map((f) => scanFile(f, absRoot, profile, { cssVars }));
    applyCrossFileEntityClustering(scannedAll, profile);
    for (const sf of scannedAll) hotspotMap.set(sf.file, sf.hotspots);
  }

  const ledger = loadAuditLedger(absRoot);
  // Note: sessionBaselineHashes is snapshotted strictly by --start-session BEFORE edits begin (never mid-flight after edits!)
  const recorded = [];
  const rejected = [];
  const nowIso = new Date().toISOString();

  for (const item of rawList) {
    const absFile = fs.existsSync(path.resolve(process.cwd(), item)) ? path.resolve(process.cwd(), item) : path.resolve(absRoot, item);
    if (!fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) {
      rejected.push({ file: item, reason: 'file-not-found-on-disk' });
      continue;
    }
    const rel = path.relative(absRoot, absFile).replace(/\\/g, '/');
    const curHash = hashFileShort(absFile);
    const prevEntry = ledger.entries[rel] || {};
    const { outMap: inlineHotspotMap, outItems: inlineHotspotItems, confirmedHotspots } = normalizeHotspotDispositions(options.hotspotDispositions, nowIso);
    const inheritedDisps = { ...extractInheritedRuleDispositions(prevEntry), ...inlineHotspotMap };
    const prevHasDisp = prevEntry.fileHash === curHash && isExceptionLikeStatus(prevEntry.status);
    const effectiveReason = dispositionReason || (prevHasDisp ? (prevEntry.dispositionReason || prevEntry.exceptionReason || '') : '');
    const hs = hotspotMap.get(rel) || [];
    const blocking = (isTargetUiFile(absFile) && !effectiveReason) ? hs.filter((h) => {
      if (h.severity === 'low') return false;
      if (h.rule === 'CROSS_FILE_ENTITY_CARD_DRIFT' && h.severity === 'medium' && rawNotes.trim().length >= 6) return false;
      const priorRuleDisp = (h.anchor && inheritedDisps[h.anchor]) || inheritedDisps[h.rule] || inheritedDisps['*'];
      return !(priorRuleDisp && String(priorRuleDisp.reason || '').length >= 10);
    }) : [];
    if (status === 'PASS' && blocking.length > 0) {
      rejected.push({
        file: rel,
        reason: 'unresolved-static-hotspots',
        hint: 'Fix hotspots, attach per-hotspot hotspotDispositions: [{ rule, status: "FALSE_POSITIVE", reason }], or in Mode B use status "CONFIRMED_DEFECT".',
        blockingHotspots: blocking.map((b) => `${b.lines} [${b.severity}|${b.rule}]`)
      });
      continue;
    }

    let finalStatus = status;
    if (status === 'PASS' && effectiveReason) {
      if (dispositionType === 'false-positive') finalStatus = 'FALSE_POSITIVE';
      else if (dispositionType === 'deferred-debt') finalStatus = 'DEFERRED';
      else if (dispositionType === 'architectural-exception') finalStatus = 'ARCH_EXCEPTION';
      else finalStatus = prevHasDisp ? prevEntry.status : 'ARCH_EXCEPTION';
    }
    const canonicalNote = formatCanonicalLedgerNote({
      status: finalStatus,
      actor,
      gates: 'R1-R6',
      rulesFixed,
      rawNote: rawNotes || effectiveReason || prevEntry.notes || ''
    });

    const nextRuleDisps = { ...inheritedDisps };
    if (status === 'PASS' && effectiveReason) {
      const targetRules = (Array.isArray(options.disposedRules) && options.disposedRules.length > 0)
        ? options.disposedRules
        : (hs.length > 0 ? [...new Set(hs.map((h) => h.rule))] : ['*']);
      for (const rId of targetRules) {
        nextRuleDisps[rId] = { status: finalStatus, dispositionType: dispositionType || 'architectural-exception', reason: effectiveReason, updatedAt: nowIso };
      }
    }
    const hasBrowserEv = Boolean(options.browserEvidence?.passed || ledger.lastBrowserVerification?.passed);
    const fastPath = (finalStatus === 'PASS' && !isJudgeSignoff && prevEntry.prescribedFix)
      ? verifyPrescribedFixApplied(absFile, curHash, prevEntry.prescribedFix, blocking, hasBrowserEv)
      : { eligible: false };
    const autoJudgeFastPath = Boolean(fastPath.eligible);
    const nextEntry = {
      ...prevEntry,
      fileHash: curHash,
      status: finalStatus,
      rubricVersion: CATALOG.rubricVersion,
      actor,
      gatesVerified: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'],
      ...(rulesFixed.length > 0 ? { rulesResolved: rulesFixed } : {}),
      ...(Object.keys(nextRuleDisps).length > 0 ? { ruleDispositions: nextRuleDisps } : {}),
      ...(inlineHotspotItems.length > 0 ? { hotspotDispositions: inlineHotspotItems, hasScopedDispositions: true } : {}),
      ...(finalStatus === 'OPEN_ISSUES' && confirmedHotspots.length > 0 ? { confirmedDefects: confirmedHotspots } : {}),
      notes: canonicalNote,
      ...(effectiveReason ? { dispositionType: dispositionType || prevEntry.dispositionType || 'architectural-exception', dispositionReason: effectiveReason, exceptionReason: effectiveReason } : {}),
      ...(prevEntry.initialSeenHash ? {} : { initialSeenHash: ledger.sessionBaselineHashes?.[rel] || curHash }),
      ...(options.markModified ? { modifiedInSession: true } : {}),
      ...(options.prescribedFix && status === 'OPEN_ISSUES' ? { prescribedFix: { ...options.prescribedFix, prescribedFromHash: curHash, targetOccurrenceCountBefore: options.prescribedFix.targetSnippet ? countStandaloneSnippetOccurrences(fs.readFileSync(absFile, 'utf8'), options.prescribedFix.targetSnippet) : 0, prescribedAt: nowIso } } : {}),
      ...(((isJudgeSignoff && status === 'PASS') || (autoJudgeFastPath && isResolvedStatus(finalStatus))) ? {
        judgeHash: curHash,
        judgeNotes: autoJudgeFastPath ? `[JUDGE_FAST_PATH|prescribedFix] ${fastPath.rationale}` : canonicalNote,
        judgeVerifiedAt: nowIso,
        ...(autoJudgeFastPath ? { judgeAutoApprovedBy: 'prescribed-fix-fast-path' } : {})
      } : {}),
      updatedAt: nowIso
    };
    if (finalStatus !== 'OPEN_ISSUES') delete nextEntry.confirmedDefects;
    if (autoJudgeFastPath || isJudgeSignoff) delete nextEntry.prescribedFix;
    if (status === 'OPEN_ISSUES' && options.clearJudgeSignoff) { delete nextEntry.judgeHash; delete nextEntry.judgeNotes; delete nextEntry.judgeAutoApprovedBy; }
    if (options.browserEvidence?.passed) ledger.lastBrowserVerification = { ...options.browserEvidence, verifiedAt: nowIso };
    ledger.entries[rel] = nextEntry;
    recorded.push(rel);
  }

  const savedPath = saveAuditLedger(absRoot, ledger);
  if (rejected.length > 0) {
    for (const r of rejected) {
      process.stderr.write(`[UX-LEDGER REJECTED] ${r.file} -> ${r.reason}${r.blockingHotspots ? ': ' + r.blockingHotspots.join(', ') : ''}\n`);
      if (r.hint) process.stderr.write(`  Remediation: ${r.hint}\n`);
    }
  }
  return {
    ok: rejected.length === 0,
    savedLedgerPath: savedPath,
    mode: isJudgeSignoff ? 'judge-signoff' : (dispositionType || actor),
    status,
    recordedCount: recorded.length,
    recorded,
    rejected
  };
}

export function loadOrMigrateProfile(cfgPath, rootDir, options = {}) {
  const allowWrite = Boolean(options.allowWrite);
  const hintTargetDir = options.hintTargetDir || null;
  if (allowWrite) syncBaselineHeaderVersionIfSafe(rootDir);
  if (!fs.existsSync(cfgPath)) return probeEnvironment(rootDir, null, hintTargetDir);
  const existing = readJsonSafe(cfgPath);
  if (!existing) return probeEnvironment(rootDir, null, hintTargetDir);

  const baselineInfo = inspectBaselineGuidelines(rootDir);
  const disabledNow = new Set(existing?.ruleOverrides?.disabledRules || []);
  const needsDesktopSync = baselineInfo.desktopOnly && !disabledNow.has('MOBILE_SUB_16PX_INPUT');
  const configChanged = Boolean(existing.configFingerprint !== computeConfigFingerprint(rootDir, hintTargetDir));
  const hasAnyGates = Array.isArray(existing.qualityGates) && existing.qualityGates.length > 0;
  const missingTscGate = (!hasAnyGates || !(existing.qualityGates || []).some((g) => /\b(?:typecheck|type-check|tsc)\b/.test(g))) && (fs.existsSync(path.join(path.resolve(rootDir), 'tsconfig.json')) || (existing.sourceRoots || []).some((sr) => fs.existsSync(path.join(path.resolve(rootDir), path.dirname(sr), 'tsconfig.json'))));
  const needsSchemaUpgrade =
    (existing.schemaVersion || 1) < CURRENT_SCHEMA_VERSION ||
    existing.skillVersion !== SKILL_VERSION ||
    !existing.techStack?.uiStylingSystem ||
    missingTscGate;

  if (needsSchemaUpgrade || needsDesktopSync || configChanged) {
    const mergedOverrides = { ...(existing.ruleOverrides || {}), ...(Array.isArray(existing.scopedIgnores) ? { scopedIgnores: [...(existing.ruleOverrides?.scopedIgnores || []), ...existing.scopedIgnores] } : {}) };
    const refreshed = probeEnvironment(rootDir, mergedOverrides, hintTargetDir);
    if (!hasAnyGates && refreshed.qualityGates?.length > 0) { refreshed.autoBackfilledGates = refreshed.qualityGates; try { existing.qualityGates = refreshed.qualityGates; fs.writeFileSync(cfgPath, JSON.stringify(existing, null, 2) + '\n', 'utf8'); } catch {} }
    if (existing.shardMaxFiles) refreshed.shardMaxFiles = existing.shardMaxFiles;
    if (Number(existing.qualityGateTimeoutMs) >= 1000) refreshed.qualityGateTimeoutMs = existing.qualityGateTimeoutMs;
    if (existing.browserVerificationPolicy) refreshed.browserVerificationPolicy = existing.browserVerificationPolicy;
    if (existing.browserHarness?.customActor && !refreshed.browserHarness?.customActor) refreshed.browserHarness = { ...(refreshed.browserHarness || {}), customActor: existing.browserHarness.customActor };
    if (existing.workflowPreferences) {
      refreshed.workflowPreferences = { ...refreshed.workflowPreferences, ...existing.workflowPreferences };
    }
    if (Array.isArray(existing.projectConventions) && existing.projectConventions.length > 0) refreshed.projectConventions = existing.projectConventions;
    if (Array.isArray(existing.customRules) && existing.customRules.length > 0) refreshed.customRules = existing.customRules;
    if (existing.conventionsConfig && typeof existing.conventionsConfig === 'object') refreshed.conventionsConfig = { ...refreshed.conventionsConfig, ...existing.conventionsConfig };
    if (existing.rolePreset && existing.rolePreset.autoInferred === false) refreshed.rolePreset = existing.rolePreset;
    if (!refreshed.capsDetectedFromConfig) {
      if (existing.componentLinesSoftCap && refreshed.componentLinesSoftCap === 400) refreshed.componentLinesSoftCap = existing.componentLinesSoftCap;
      if (existing.componentLinesHardCap && refreshed.componentLinesHardCap === 700) refreshed.componentLinesHardCap = existing.componentLinesHardCap;
    }
    if (allowWrite) {
      try {
        fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
        fs.writeFileSync(cfgPath, JSON.stringify(refreshed, null, 2) + '\n', 'utf8');
      } catch {}
    }
    return refreshed;
  }
  return existing;
}

export function stampMergedSharedFilesInLedger(repoRoot, appliedFiles) {
  if (!appliedFiles?.length) return;
  const ledSw = loadAuditLedger(repoRoot);
  let swStamped = false;
  for (const relSw of appliedFiles) {
    if (ledSw.entries?.[relSw]) { ledSw.entries[relSw].fileHash = hashFileShort(path.join(path.resolve(repoRoot), relSw)); ledSw.entries[relSw].actor = 'lead-shared-merge'; swStamped = true; }
  }
  if (swStamped) saveAuditLedger(repoRoot, ledSw);
}

export function runMigrateLedger(repoRoot, profile) {
  const absRoot = path.resolve(repoRoot), ledger = loadAuditLedger(absRoot);
  const cssVars = loadProjectCssVarColors(absRoot, profile.sourceRoots);
  const scannedAll = walkUiFiles(absRoot).map((f) => scanFile(f, absRoot, profile, { cssVars }));
  applyCrossFileEntityClustering(scannedAll, profile);
  const scanMap = new Map(scannedAll.map((s) => [s.file, s]));
  const migrated = [], heldBackByNewRules = [], modifiedOnDisk = [];
  for (const [rel, entry] of Object.entries(ledger.entries)) {
    if (entry.rubricVersion === CATALOG.rubricVersion) continue;
    const full = path.join(absRoot, rel);
    if (!fs.existsSync(full)) continue;
    if (hashFileShort(full) !== entry.fileHash) { modifiedOnDisk.push(rel); continue; }
    const sf = scanMap.get(rel);
    const hasDisp = isExceptionLikeStatus(entry.status) && (entry.dispositionReason || entry.exceptionReason || '').length >= 12;
    const blocking = (!sf || hasDisp) ? [] : sf.hotspots.filter((h) => h.severity !== 'low');
    if (blocking.length > 0 || sf?.programmaticTouchRisk) heldBackByNewRules.push({ file: rel, fromRubric: entry.rubricVersion, newBlockingRules: blocking.map((b) => b.rule) });
    else if (isResolvedStatus(entry.status)) {
      entry.notes = formatCanonicalLedgerNote({ status: entry.status, actor: 'rubric-migrator', rawNote: `Fast-forwarded clean unchanged SHA-1 from rubric ${entry.rubricVersion || 'legacy'} to ${CATALOG.rubricVersion}` });
      entry.rubricVersion = CATALOG.rubricVersion; entry.migratedAt = new Date().toISOString(); migrated.push(rel);
    }
  }
  return { ok: true, savedLedgerPath: saveAuditLedger(absRoot, ledger), targetRubricVersion: CATALOG.rubricVersion, migratedUnchangedCount: migrated.length, heldBackByNewRulesCount: heldBackByNewRules.length, modifiedSincePriorSignoffCount: modifiedOnDisk.length, migrated, heldBackByNewRules };
}
