import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CATALOG, SKILL_VERSION } from './catalog.js';
import { readJsonSafe, isTargetUiFile, walkUiFiles, resolveGitChangedFiles } from './fs-and-baseline.js';
import { scanFile } from './file-scanner.js';
import { applyCrossFileEntityClustering } from './entity-cluster.js';
import { loadProjectCssVarColors } from './color-contrast.js';

export function resolveLedgerPath(repoRoot) {
  return path.join(path.resolve(repoRoot), '.ux', 'audit-ledger.json');
}

export function loadAuditLedger(repoRoot) {
  const p = resolveLedgerPath(repoRoot);
  const data = fs.existsSync(p) ? readJsonSafe(p) : null;
  if (!data || typeof data.entries !== 'object' || data.entries === null) {
    return { rubricVersion: CATALOG.rubricVersion, skillVersion: SKILL_VERSION, updatedAt: null, entries: {} };
  }
  return data;
}

export function saveAuditLedger(repoRoot, ledger) {
  const p = resolveLedgerPath(repoRoot);
  ledger.rubricVersion = CATALOG.rubricVersion;
  ledger.skillVersion = SKILL_VERSION;
  ledger.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
  return p;
}

export function hashFileShort(absPath) {
  const content = fs.readFileSync(absPath, 'utf8');
  return crypto.createHash('sha1').update(content).digest('hex').slice(0, 12);
}

function isPassStatus(st) {
  return st === 'PASS' || st === 'PASS_WITH_EXCEPTION';
}

export function applyLedgerToScannedFiles(scannedFiles, urlSyncHooks, repoRoot, ledger, options = {}) {
  const forceRescan = Boolean(options.forceRescan);
  const includeLow = Boolean(options.includeLow);
  const compact = Boolean(options.compact);
  const absRoot = path.resolve(repoRoot);
  const entries = ledger?.entries || {};

  let verifiedUnchangedCount = 0;
  let statelessLeafSkippedCount = 0;
  const pendingFiles = [];
  const knownOpenIssues = [];
  const scannedSet = new Set(scannedFiles.map((s) => s.file));

  for (const sf of scannedFiles) {
    const entry = entries[sf.file];
    const sameHashAndRubric = Boolean(!forceRescan && entry && entry.fileHash === sf.fileHash && entry.rubricVersion === CATALOG.rubricVersion);
    const hasApprovedException = Boolean(sameHashAndRubric && entry.status === 'PASS_WITH_EXCEPTION' && (entry.exceptionReason || '').length >= 12);
    const hasBlockingStatic = !hasApprovedException && sf.hotspots.some((h) => includeLow || h.severity !== 'low');

    if (hasBlockingStatic) {
      sf.needsShardDispatch = true;
      sf.dispatchReason = 'static-hotspots';
      pendingFiles.push(sf.file);
    } else if (sf.requiresSemanticAudit) {
      if (sameHashAndRubric && isPassStatus(entry.status)) {
        sf.needsShardDispatch = false;
        sf.dispatchReason = 'verified-unchanged';
        verifiedUnchangedCount += 1;
      } else {
        sf.needsShardDispatch = true;
        if (sameHashAndRubric && entry.status === 'OPEN_ISSUES') {
          sf.dispatchReason = 'recorded-open-issues';
          sf.recordedOpenIssue = entry.notes || 'Previously recorded semantic UX issue';
          knownOpenIssues.push({ file: sf.file, notes: sf.recordedOpenIssue });
        } else {
          sf.dispatchReason = entry ? 'modified-since-audit' : 'unaudited-interactive-surface';
        }
        pendingFiles.push(sf.file);
      }
    } else {
      sf.needsShardDispatch = false;
      sf.dispatchReason = 'stateless-leaf-exempt';
      statelessLeafSkippedCount += 1;
    }
  }

  const pendingUrlSyncHooks = [];
  for (const hookStr of (urlSyncHooks || [])) {
    if (hookStr.startsWith('...')) continue;
    const hookRel = hookStr.split(':')[0];
    if (scannedSet.has(hookRel)) continue;
    const fullHook = path.join(absRoot, hookRel);
    if (!fs.existsSync(fullHook)) continue;
    const hHash = hashFileShort(fullHook);
    const entry = entries[hookRel];
    const sameHashAndRubric = Boolean(!forceRescan && entry && entry.fileHash === hHash && entry.rubricVersion === CATALOG.rubricVersion);
    if (sameHashAndRubric && isPassStatus(entry.status)) {
      verifiedUnchangedCount += 1;
    } else {
      if (sameHashAndRubric && entry.status === 'OPEN_ISSUES') knownOpenIssues.push({ file: hookRel, notes: entry.notes || 'Open URL sync issue' });
      pendingUrlSyncHooks.push(hookRel);
      pendingFiles.push(hookRel);
    }
  }

  return {
    ledgerPath: '.ux/audit-ledger.json',
    rubricVersion: CATALOG.rubricVersion,
    forceRescan,
    totalInteractiveSurfaces: verifiedUnchangedCount + pendingFiles.length,
    verifiedUnchangedCount,
    statelessLeafSkippedCount,
    pendingAuditCount: pendingFiles.length,
    pendingUrlSyncHooks,
    ...(compact ? {} : { pendingFiles }),
    knownOpenIssues
  };
}

export function markFilesInLedger(repoRoot, profile, csvFiles, status, options = {}) {
  const absRoot = path.resolve(repoRoot);
  const notes = String(options.notes || '');
  const exceptionReason = String(options.allowException || '').trim();
  const isJudgeSignoff = Boolean(options.isJudgeSignoff);
  const rawList = String(csvFiles || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (rawList.length === 0) {
    return { ok: false, error: 'Provide explicit comma-separated file paths.' };
  }
  if (options.allowException !== undefined && options.allowException !== null && exceptionReason.length < 12) {
    return { ok: false, error: '--allow-exception requires a concrete architectural justification (>= 12 chars).' };
  }

  const hotspotMap = new Map();
  if (status === 'PASS') {
    const cssVars = loadProjectCssVarColors(absRoot, profile.sourceRoots);
    const allUi = walkUiFiles(absRoot);
    const scannedAll = allUi.map((f) => scanFile(f, absRoot, profile, { cssVars }));
    applyCrossFileEntityClustering(scannedAll);
    for (const sf of scannedAll) hotspotMap.set(sf.file, sf.hotspots);
  }

  const ledger = loadAuditLedger(absRoot);
  const recorded = [];
  const rejected = [];
  const nowIso = new Date().toISOString();

  for (const item of rawList) {
    const absFile = fs.existsSync(path.resolve(process.cwd(), item))
      ? path.resolve(process.cwd(), item)
      : path.resolve(absRoot, item);
    if (!fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) {
      rejected.push({ file: item, reason: 'file-not-found' });
      continue;
    }
    const rel = path.relative(absRoot, absFile).replace(/\\/g, '/');
    const curHash = hashFileShort(absFile);
    const prevEntry = ledger.entries[rel] || {};
    const effectiveException = exceptionReason || (prevEntry.fileHash === curHash && prevEntry.status === 'PASS_WITH_EXCEPTION' ? prevEntry.exceptionReason : '');

    if (status === 'PASS' && isTargetUiFile(absFile) && !effectiveException) {
      const hs = hotspotMap.get(rel) || [];
      const blocking = hs.filter((h) => {
        if (h.severity === 'low') return false;
        if (h.rule === 'CROSS_FILE_ENTITY_CARD_DRIFT' && h.severity === 'medium' && notes.trim().length >= 6) return false;
        return true;
      });
      if (blocking.length > 0) {
        rejected.push({
          file: rel,
          reason: 'unresolved-static-hotspots',
          hint: 'Fix hotspots, add // ux-ignore: RULE_ID, configure scopedIgnores in .ux/env-profile.json, or pass --allow-exception "<reason>"',
          blockingHotspots: blocking.map((b) => `${b.lines} [${b.severity}|${b.rule}]`)
        });
        continue;
      }
    }

    const finalStatus = status === 'PASS' && effectiveException ? 'PASS_WITH_EXCEPTION' : status;
    ledger.entries[rel] = {
      ...prevEntry,
      fileHash: curHash,
      status: finalStatus,
      rubricVersion: CATALOG.rubricVersion,
      notes: notes || prevEntry.notes || (isPassStatus(finalStatus) ? '6-gate UX rubric verified' : 'Open semantic UX findings'),
      ...(effectiveException ? { exceptionReason: effectiveException } : {}),
      ...(prevEntry.initialSeenHash ? {} : { initialSeenHash: curHash }),
      ...(options.markModified ? { modifiedInSession: true } : {}),
      ...(isJudgeSignoff ? { judgeHash: curHash, judgeNotes: notes || 'Independent Final Judge PASS', judgeVerifiedAt: nowIso } : {}),
      updatedAt: nowIso
    };
    recorded.push(rel);
  }

  const savedPath = saveAuditLedger(absRoot, ledger);
  return {
    ok: rejected.length === 0,
    savedLedgerPath: savedPath,
    mode: isJudgeSignoff ? 'judge-signoff' : 'shard-audit',
    status,
    recordedCount: recorded.length,
    recorded,
    rejected
  };
}

export function verifyConvergence(scannedFiles, urlSyncHooks, repoRoot, ledger, options = {}) {
  const auditOnly = Boolean(options.auditOnly);
  const skipJudge = Boolean(options.skipJudge);
  const absRoot = path.resolve(repoRoot);
  const entries = ledger?.entries || {};
  const unresolvedStatic = [];
  const unverifiedFiles = [];
  const openIssueFiles = [];
  const scannedSet = new Set(scannedFiles.map((s) => s.file));
  const currentHashMap = new Map();

  for (const sf of scannedFiles) {
    currentHashMap.set(sf.file, sf.fileHash);
    const entry = entries[sf.file];
    const sameHash = Boolean(entry && entry.fileHash === sf.fileHash && entry.rubricVersion === CATALOG.rubricVersion);
    const hasException = Boolean(sameHash && entry.status === 'PASS_WITH_EXCEPTION' && (entry.exceptionReason || '').length >= 12);
    const intentionalCrossDensitySigned = Boolean(sameHash && isPassStatus(entry.status) && (entry.notes || '').trim().length >= 6);

    const blocking = hasException ? [] : sf.hotspots.filter((h) => {
      if (h.severity === 'low') return false;
      if (h.rule === 'CROSS_FILE_ENTITY_CARD_DRIFT' && h.severity === 'medium' && intentionalCrossDensitySigned) return false;
      return true;
    });
    if (blocking.length > 0) {
      unresolvedStatic.push({ file: sf.file, hotspots: blocking.map((b) => `${b.lines} [${b.severity}|${b.rule}]`) });
    }

    if (sf.requiresSemanticAudit || blocking.length > 0) {
      if (!sameHash) unverifiedFiles.push({ file: sf.file, reason: entry ? 'modified-after-signoff' : 'never-audited' });
      else if (entry.status === 'OPEN_ISSUES') openIssueFiles.push({ file: sf.file, notes: entry.notes });
    }
  }

  for (const hookStr of (urlSyncHooks || [])) {
    if (hookStr.startsWith('...')) continue;
    const hookRel = hookStr.split(':')[0];
    if (scannedSet.has(hookRel)) continue;
    const fullHook = path.join(absRoot, hookRel);
    if (!fs.existsSync(fullHook)) continue;
    const hHash = hashFileShort(fullHook);
    currentHashMap.set(hookRel, hHash);
    const entry = entries[hookRel];
    const sameHash = Boolean(entry && entry.fileHash === hHash && entry.rubricVersion === CATALOG.rubricVersion);
    if (!sameHash) unverifiedFiles.push({ file: hookRel, reason: entry ? 'modified-after-signoff' : 'never-audited-url-hook' });
    else if (entry.status === 'OPEN_ISSUES') openIssueFiles.push({ file: hookRel, notes: entry.notes });
  }

  // Independent Final Judge Gate: mandatory when >= judgeMinModifiedFiles (default: 2) files were modified!
  const gitModifiedRel = resolveGitChangedFiles(absRoot, null)
    .map((absF) => path.relative(absRoot, absF).replace(/\\/g, '/'))
    .filter((rel) => currentHashMap.has(rel));
  const ledgerModifiedRel = [...currentHashMap.keys()].filter((rel) => {
    const e = entries[rel];
    return Boolean(e && (e.modifiedInSession || (e.initialSeenHash && e.initialSeenHash !== currentHashMap.get(rel))));
  });
  const modifiedSet = new Set([...gitModifiedRel, ...ledgerModifiedRel]);
  if (typeof options.explicitModifiedCsv === 'string' && options.explicitModifiedCsv.trim()) {
    for (const raw of options.explicitModifiedCsv.split(',').map((s) => s.trim()).filter(Boolean)) {
      const absF = fs.existsSync(path.resolve(process.cwd(), raw)) ? path.resolve(process.cwd(), raw) : path.resolve(absRoot, raw);
      const rel = path.relative(absRoot, absF).replace(/\\/g, '/');
      if (currentHashMap.has(rel)) modifiedSet.add(rel);
    }
  }

  const modifiedFiles = [...modifiedSet].sort();
  const minJudgeFiles = CATALOG.judgeMinModifiedFiles || 2;
  const judgeRequired = !auditOnly && !skipJudge && modifiedFiles.length >= minJudgeFiles;
  const missingJudgeFiles = judgeRequired
    ? modifiedFiles.filter((rel) => {
        const e = entries[rel];
        return !(e && e.judgeHash === currentHashMap.get(rel));
      })
    : [];

  const converged = auditOnly
    ? unverifiedFiles.length === 0
    : (unresolvedStatic.length === 0 && unverifiedFiles.length === 0 && openIssueFiles.length === 0 && missingJudgeFiles.length === 0);

  return {
    mode: auditOnly ? 'audit-only' : 'refactor-zero-defect',
    converged,
    modifiedFileCount: modifiedFiles.length,
    judgeGateRequired: judgeRequired,
    judgeMinModifiedFiles: minJudgeFiles,
    missingJudgeSignoffCount: missingJudgeFiles.length,
    unresolvedStaticFileCount: unresolvedStatic.length,
    unverifiedSurfaceCount: unverifiedFiles.length,
    openSemanticIssueFileCount: openIssueFiles.length,
    ...(missingJudgeFiles.length > 0 ? { missingJudgeFiles } : {}),
    unresolvedStatic,
    unverifiedFiles,
    openIssueFiles
  };
}
