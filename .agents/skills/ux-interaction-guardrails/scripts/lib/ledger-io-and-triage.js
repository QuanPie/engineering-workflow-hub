import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CATALOG, SKILL_VERSION, resolveCliCommand } from './catalog.js';
import { isResolvedStatus, isExceptionLikeStatus, extractInheritedRuleDispositions, applyRuleDispositionSuppressions } from './catalog.js';
import { readJsonSafe, walkUiFiles } from './fs-and-baseline.js';
import { isDedicatedUrlSyncHookPath } from './line-and-surface-probes.js';

export function resolveLedgerPath(repoRoot) {
  return path.join(path.resolve(repoRoot), '.ux', 'audit-ledger.json');
}

export function hashFileShort(absPath) {
  const content = fs.readFileSync(absPath, 'utf8');
  return crypto.createHash('sha1').update(content).digest('hex').slice(0, 12);
}

export function loadAuditLedger(repoRoot) {
  const p = resolveLedgerPath(repoRoot);
  const absRoot = path.resolve(repoRoot);
  const data = fs.existsSync(p) ? readJsonSafe(p) : null;
  if (!data || typeof data.entries !== 'object' || data.entries === null) {
    return { rubricVersion: CATALOG.rubricVersion, skillVersion: SKILL_VERSION, updatedAt: null, stalePrunedCount: 0, sessionBaselineHashes: {}, entries: {} };
  }
  let stalePrunedCount = 0;
  const cleanEntries = {};
  for (const [rel, val] of Object.entries(data.entries)) {
    const full = path.join(absRoot, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) cleanEntries[rel] = val;
    else stalePrunedCount += 1;
  }
  return {
    ...data,
    stalePrunedCount,
    sessionBaselineHashes: (data.sessionBaselineHashes && typeof data.sessionBaselineHashes === 'object') ? data.sessionBaselineHashes : {},
    entries: cleanEntries
  };
}

export function saveAuditLedger(repoRoot, ledger) {
  const p = resolveLedgerPath(repoRoot);
  const toSave = { ...ledger };
  delete toSave.stalePrunedCount;
  toSave.rubricVersion = CATALOG.rubricVersion;
  toSave.skillVersion = SKILL_VERSION;
  toSave.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmpPath = `${p}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(toSave, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, p);
  return p;
}

export function ensureSessionBaselineSnapshot(absRoot, ledger, excludeRels = new Set()) {
  if (!ledger.sessionBaselineHashes || typeof ledger.sessionBaselineHashes !== 'object') {
    ledger.sessionBaselineHashes = {};
  }
  if (Object.keys(ledger.sessionBaselineHashes).length > 0) return;
  for (const f of walkUiFiles(absRoot)) {
    const rel = path.relative(absRoot, f).replace(/\\/g, '/');
    if (!excludeRels.has(rel)) ledger.sessionBaselineHashes[rel] = hashFileShort(f);
  }
}

export function classifyFileRiskTier(sf, hasBlockingStatic, deepAll = false) {
  if (hasBlockingStatic || sf.programmaticTouchRisk) return 'tier1-high';
  const tags = new Set(sf.semanticSurfaceTags || []);
  if (tags.has('form-surface') || tags.has('tab-switcher') || tags.has('entity-renderer') || tags.has('dynamic-layout')) return 'tier1-high';
  if (tags.has('route-or-view') || tags.has('async-data')) return 'tier2-medium';
  if (deepAll && tags.has('interactive-component')) return 'tier2-medium';
  return 'tier3-low-static-clean';
}

export function applyLedgerToScannedFiles(scannedFiles, urlSyncHooks, repoRoot, ledger, options = {}) {
  const suppStats = applyRuleDispositionSuppressions(scannedFiles, ledger, Boolean(options.forceRescan));
  const forceRescan = Boolean(options.forceRescan);
  const includeLow = Boolean(options.includeLow);
  const compact = Boolean(options.compact);
  const deepAll = Boolean(options.deepAll);
  const absRoot = path.resolve(repoRoot);
  const entries = ledger?.entries || {};
  let verifiedUnchangedCount = 0;
  let staticCleanTier3SkippedCount = 0;
  const staleRubricSameHashFiles = [];
  const staleRubricVersions = new Set();
  const tierCounts = { tier1High: 0, tier2Medium: 0, tier3StaticClean: 0 };
  const pendingFiles = [];
  const knownOpenIssues = [];
  const deferredDebtFiles = [];
  const scannedSet = new Set(scannedFiles.map((s) => s.file));

  for (const sf of scannedFiles) {
    const entry = entries[sf.file];
    const sameHash = Boolean(!forceRescan && entry && entry.fileHash === sf.fileHash);
    const rubricMismatchOnUnchanged = Boolean(sameHash && entry.rubricVersion && entry.rubricVersion !== CATALOG.rubricVersion && isResolvedStatus(entry.status));
    const sameHashAndRubric = Boolean(sameHash && entry.rubricVersion === CATALOG.rubricVersion);
    const hasTypedDisposition = Boolean(sameHashAndRubric && isExceptionLikeStatus(entry.status) && (entry.dispositionReason || entry.exceptionReason || '').length >= 12);
    const hasBlockingStatic = !hasTypedDisposition && sf.hotspots.some((h) => includeLow || h.severity !== 'low');
    sf.riskTier = classifyFileRiskTier(sf, hasBlockingStatic, deepAll);
    if (sf.riskTier === 'tier1-high') tierCounts.tier1High += 1;
    else if (sf.riskTier === 'tier2-medium') tierCounts.tier2Medium += 1;
    else tierCounts.tier3StaticClean += 1;
    if (rubricMismatchOnUnchanged && sf.riskTier !== 'tier3-low-static-clean') {
      staleRubricSameHashFiles.push(sf.file);
      staleRubricVersions.add(entry.rubricVersion);
    }
    if (sameHashAndRubric && entry.status === 'DEFERRED') {
      deferredDebtFiles.push({ file: sf.file, reason: entry.dispositionReason || entry.exceptionReason || entry.notes });
    }
    const priorDisps = extractInheritedRuleDispositions(entry);
    const isPriorOpenDefect = Boolean(entry && entry.status === 'OPEN_ISSUES');
    if (isPriorOpenDefect) {
      sf.fixerActionClass = 'MUST_FIX_CONFIRMED_DEFECT';
      const notADefectRules = Object.entries(priorDisps).filter(([k, v]) => !k.includes('#') && (v.status === 'FALSE_POSITIVE' || v.status === 'ARCH_EXCEPTION')).map(([k]) => k);
      const deferredOutOfScopeRules = Object.entries(priorDisps).filter(([k, v]) => !k.includes('#') && v.status === 'DEFERRED').map(([k]) => k);
      sf.priorAuditVerdict = {
        status: 'CONFIRMED_DEFECT',
        defectSummary: String(entry.notes || '').replace(/^\[[A-Z_]+\|[^\]]+\]\s*/, ''),
        ...(Array.isArray(entry.confirmedDefects) && entry.confirmedDefects.length > 0 ? { confirmedDefects: entry.confirmedDefects } : {}),
        ...(notADefectRules.length > 0 ? { notADefectRules, preSuppressedFpRules: notADefectRules } : {}),
        ...(deferredOutOfScopeRules.length > 0 ? { deferredOutOfScopeRules } : {})
      };
    } else if (hasBlockingStatic) {
      sf.fixerActionClass = 'TRIAGE_AND_FIX_STATIC_HOTSPOTS';
    } else {
      sf.fixerActionClass = 'READ_ONLY_SEMANTIC_CHECK';
    }
    if (isPriorOpenDefect || hasBlockingStatic) {
      sf.needsShardDispatch = true;
      sf.dispatchReason = isPriorOpenDefect ? 'recorded-open-issues' : 'static-hotspots';
      if (isPriorOpenDefect) {
        sf.riskTier = 'tier1-high';
        sf.recordedOpenIssue = entry.notes || 'Confirmed UX defect';
        knownOpenIssues.push({ file: sf.file, notes: sf.recordedOpenIssue });
      }
      pendingFiles.push(sf.file);
    } else if (sf.riskTier === 'tier3-low-static-clean') {
      sf.needsShardDispatch = false;
      sf.dispatchReason = 'tier3-static-clean';
      staticCleanTier3SkippedCount += 1;
    } else if ((sameHashAndRubric && isResolvedStatus(entry.status)) || (rubricMismatchOnUnchanged && !sf.programmaticTouchRisk)) {
      // [#1] Clean unchanged prior-rubric entries fast-forward BEFORE shard computation so shard topology never shifts after --migrate-ledger!
      sf.needsShardDispatch = false;
      sf.dispatchReason = sameHashAndRubric ? 'verified-unchanged' : 'fast-forwardable-clean-rubric';
      verifiedUnchangedCount += 1;
    } else {
      sf.needsShardDispatch = true;
      if (sameHashAndRubric && entry.status === 'OPEN_ISSUES') {
        sf.dispatchReason = 'recorded-open-issues';
        sf.riskTier = 'tier1-high';
        sf.recordedOpenIssue = entry.notes || 'Previously recorded semantic UX issue';
        knownOpenIssues.push({ file: sf.file, notes: sf.recordedOpenIssue });
      } else if (rubricMismatchOnUnchanged) {
        sf.dispatchReason = `rubric-upgrade-${entry.rubricVersion}-to-${CATALOG.rubricVersion}`;
      } else {
        sf.dispatchReason = entry ? 'modified-since-audit' : `unaudited-${sf.riskTier}`;
      }
      pendingFiles.push(sf.file);
    }
  }

  const pendingUrlSyncHooks = [];
  for (const hookStr of (urlSyncHooks || [])) {
    if (hookStr.startsWith('...')) continue;
    const hookRel = hookStr.split(':')[0];
    if (scannedSet.has(hookRel)) continue;
    if (!isDedicatedUrlSyncHookPath(hookRel) && entries[hookRel]?.status !== 'OPEN_ISSUES') continue;
    const fullHook = path.join(absRoot, hookRel);
    if (!fs.existsSync(fullHook) || !fs.statSync(fullHook).isFile()) continue;
    const hHash = hashFileShort(fullHook);
    const entry = entries[hookRel];
    const sameHookHash = Boolean(!forceRescan && entry && entry.fileHash === hHash);
    const sameHashAndRubric = Boolean(sameHookHash && entry.rubricVersion === CATALOG.rubricVersion);
    if (sameHookHash && isResolvedStatus(entry.status)) {
      if (entry.rubricVersion && entry.rubricVersion !== CATALOG.rubricVersion) {
        staleRubricSameHashFiles.push(hookRel);
        staleRubricVersions.add(entry.rubricVersion);
      }
      verifiedUnchangedCount += 1;
    } else {
      if (entry && entry.fileHash === hHash && entry.rubricVersion && entry.rubricVersion !== CATALOG.rubricVersion) {
        staleRubricSameHashFiles.push(hookRel);
        staleRubricVersions.add(entry.rubricVersion);
      }
      if (sameHashAndRubric && entry.status === 'OPEN_ISSUES') knownOpenIssues.push({ file: hookRel, notes: entry.notes || 'Open URL sync issue' });
      pendingUrlSyncHooks.push(hookRel);
      pendingFiles.push(hookRel);
    }
  }

  const ledgerMigrationAlert = staleRubricSameHashFiles.length > 0 ? {
    staleUnchangedFileCount: staleRubricSameHashFiles.length,
    fromRubricVersions: [...staleRubricVersions],
    toRubricVersion: CATALOG.rubricVersion,
    fastForwardCommand: `${resolveCliCommand(absRoot, 'ux-scan.js')} --migrate-ledger`,
    notice: `${staleRubricSameHashFiles.length} unchanged files carry older rubric sign-offs; run --migrate-ledger BEFORE sharding to fast-forward files unaffected by new rules!`
  } : null;
  return {
    ledgerPath: '.ux/audit-ledger.json',
    rubricVersion: CATALOG.rubricVersion,
    effectiveScanStrategy: forceRescan ? 'forced-full-rescan' : (verifiedUnchangedCount > 0 ? 'ledger-incremental-continuation' : 'initial-baseline'),
    forceRescan,
    ...(ledgerMigrationAlert ? { ledgerMigrationAlert } : {}),
    staleDeletedEntriesPruned: ledger?.stalePrunedCount || 0,
    ...(suppStats.suppressedHotspotCount > 0 ? { suppressedByRuleHistoryCount: suppStats.suppressedHotspotCount } : {}),
    ...(suppStats.lowPrecisionRules.length > 0 ? { lowPrecisionRuleAlert: suppStats.lowPrecisionRules } : {}),
    riskTriage: tierCounts,
    totalInteractiveSurfaces: verifiedUnchangedCount + pendingFiles.length,
    verifiedUnchangedCount,
    statelessLeafSkippedCount: staticCleanTier3SkippedCount,
    staticCleanTier3SkippedCount,
    pendingAuditCount: pendingFiles.length,
    pendingUrlSyncHooks,
    ...(deferredDebtFiles.length > 0 ? { deferredDebtFiles } : {}),
    ...(compact ? {} : { pendingFiles }),
    knownOpenIssues
  };
}

export function resolveShardPlanPath(repoRoot) {
  return path.join(path.resolve(repoRoot), '.ux', 'shard-plan.json');
}

export function computeShardPlanId(shardsMapOrArr, sessionMode = 'default') {
  const arr = Array.isArray(shardsMapOrArr) ? shardsMapOrArr : Object.values(shardsMapOrArr || {});
  const sig = `${sessionMode || 'default'}||` + arr.map((s) => `${s.shardId}:${(s.exclusiveWriteFiles || s.files || []).join(',')}`).join('|');
  return crypto.createHash('sha1').update(sig).digest('hex').slice(0, 12);
}

export function savePinnedShardPlan(repoRoot, shards, sharedWriteFiles = [], sessionMode = null) {
  const p = resolveShardPlanPath(repoRoot);
  const planId = computeShardPlanId(shards, sessionMode);
  const plan = {
    planId,
    ...(sessionMode ? { sessionMode } : {}),
    createdAt: new Date().toISOString(),
    shardCount: shards.length,
    sharedWriteFiles,
    shards: Object.fromEntries(shards.map((s) => [s.shardId, {
      shardId: s.shardId, executionOrder: s.executionOrder, auditDepth: s.auditDepth,
      exclusiveWriteFiles: s.exclusiveWriteFiles || s.files || [], readOnlyContextFiles: s.readOnlyContextFiles || [], ...(s.fileTriage ? { fileTriage: s.fileTriage } : {})
    }]))
  };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  return p;
}

export function loadPinnedShardPlan(repoRoot) {
  const p = resolveShardPlanPath(repoRoot);
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

