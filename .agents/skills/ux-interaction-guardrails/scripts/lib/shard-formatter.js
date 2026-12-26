import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, isSharedPrimitivePath } from './catalog.js';

const SURFACE_TAG_TO_FOCUS = {
  'entity-renderer': 'shared-entity-and-component-parity',
  'tab-switcher': 'url-history-push-replace',
  'form-surface': 'dirty-form-and-crud-safety',
  'async-data': 'eta-and-anti-polling-storm',
  'dynamic-layout': 'live-resize-and-fluid-density',
  'route-or-view': 'six-gate-exhaustive-rubric',
  'interactive-component': 'six-gate-exhaustive-rubric'
};
export function computeActiveFocusAreas(fileSlice) {
  const areas = new Set();
  for (const f of fileSlice) {
    for (const h of f.hotspots) {
      const area = CATALOG.ruleToFocusArea[h.rule];
      if (area) areas.add(area);
    }
    for (const st of (f.semanticSurfaceTags || [])) {
      const mapped = SURFACE_TAG_TO_FOCUS[st];
      if (mapped) areas.add(mapped);
    }
    if (f.requiresSemanticAudit) areas.add('six-gate-exhaustive-rubric');
  }
  return [...areas].sort();
}

export function formatCompactSlices(fileSlice, includeLow = false) {
  const out = [];
  const tier1CleanBatch = [];
  const tier2FastBatch = [];
  for (const sf of fileSlice) {
    const ruleOrder = [];
    const byRule = new Map();
    for (const h of sf.hotspots) {
      if (!includeLow && h.severity === 'low') continue;
      if (!byRule.has(h.rule)) { byRule.set(h.rule, []); ruleOrder.push(h.rule); }
      byRule.get(h.rule).push(h);
    }
    if (ruleOrder.length === 0) {
      if (sf.recordedOpenIssue) out.push(`${sf.file}:1-${sf.lineCount} [SEMANTIC_AUDIT|R1-R6] Open: ${sf.recordedOpenIssue.slice(0, 80)}`);
      else if (sf.riskTier === 'tier1-high') tier1CleanBatch.push(`${path.posix.basename(sf.file)}:1-${sf.lineCount}`);
      else tier2FastBatch.push(`${path.posix.basename(sf.file)}:1-${sf.lineCount}`);
      continue;
    }
    for (const rule of ruleOrder) {
      const items = byRule.get(rule);
      const first = items[0];
      if (items.length === 1) {
        out.push(`${sf.file}:${first.lines} [S${first.stage}|${first.severity}|${first.rule}] ${first.snippet.slice(0, 95)}`);
      } else {
        const totalHits = items.reduce((acc, it) => acc + (it.count || 1), 0);
        const allLines = items.map((it) => it.lines).join(',');
        out.push(`${sf.file}:${allLines} (${totalHits}x) [S${first.stage}|${first.severity}|${first.rule}] ${first.snippet.slice(0, 88)}`);
      }
    }
  }
  const allClean = [...tier1CleanBatch, ...tier2FastBatch];
  if (allClean.length === 1 && fileSlice.length === 1) {
    const only = fileSlice[0];
    out.push(`${only.file}:1-${only.lineCount} [SEMANTIC_AUDIT|R1-R6|${(only.semanticSurfaceTags || ['view']).join('+')}]`);
  } else {
    if (tier1CleanBatch.length > 0) {
      const preview = tier1CleanBatch.length > 8 ? `${tier1CleanBatch.slice(0, 6).join(', ')}, ... (+${tier1CleanBatch.length - 6} more)` : tier1CleanBatch.join(', ');
      out.push(`[SEMANTIC_AUDIT|R1-R6] Deep state/form/URL rubric & ledger sign-off required on: ${preview}`);
    }
    if (tier2FastBatch.length > 0) {
      const preview = tier2FastBatch.length > 8 ? `${tier2FastBatch.slice(0, 6).join(', ')}, ... (+${tier2FastBatch.length - 6} more)` : tier2FastBatch.join(', ');
      out.push(`[SEMANTIC_AUDIT|R1-R6] Full 6-gate rubric & ledger sign-off required on: ${preview}`);
    }
  }
  return out;
}

function extractLineCapGuards(fileSlice, compact = false) {
  const full = fileSlice.map((s) => s.lineCapGuard).filter(Boolean);
  if (!compact || full.length <= 2) return full;
  const brief = fileSlice.filter((s) => s.lineCapGuard).slice(0, 2).map((s) => `${path.posix.basename(s.file)} (${s.lineCount}L)`);
  return [...brief, `... (+${full.length - 2} near/over cap; full directives in --shard-context)`];
}

function isStage0ArchitecturalTarget(item) {
  if (!isSharedPrimitivePath(item.file)) return false;
  const base = path.posix.basename(item.file);
  if (/(?:Modal|Dialog|Drawer|Sheet|Popover|Toolbar|AppShell|PageHeader)/i.test(base)) return true;
  return item.hotspots.some((h) => h.stage === 0 || h.rule === 'CROSS_FILE_ENTITY_CARD_DRIFT' || h.rule === 'ADHOC_MODAL_BYPASS');
}

function buildShardRecord(shardId, executionOrder, surfaceGroup, slice, fullReadOnlyFiles, compactReadOnlyRefs, compact, includeLow) {
  const exclusiveWriteFiles = slice.map((s) => s.file);
  const exclusiveSet = new Set(exclusiveWriteFiles);
  const readOnlyContextFiles = (fullReadOnlyFiles || []).filter((f) => !exclusiveSet.has(f));
  const compactRo = (compactReadOnlyRefs || []).filter((f) => !exclusiveSet.has(f));
  const confirmedDefectFiles = slice.filter((s) => s.fixerActionClass === 'MUST_FIX_CONFIRMED_DEFECT').map((s) => s.file);
  const untriagedHotspotFiles = slice.filter((s) => s.fixerActionClass === 'TRIAGE_AND_FIX_STATIC_HOTSPOTS').map((s) => s.file);
  const semanticCheckOnlyFiles = slice.filter((s) => s.fixerActionClass === 'READ_ONLY_SEMANTIC_CHECK').map((s) => s.file);
  const fileTriage = { confirmedDefectFiles, untriagedHotspotFiles, semanticCheckOnlyFiles, priorVerdicts: Object.fromEntries(slice.filter((s) => s.priorAuditVerdict).map((s) => [s.file, s.priorAuditVerdict])) };
  const staticFiles = slice.filter((s) => s.dispatchReason === 'static-hotspots').length;
  const tier1Count = slice.filter((s) => s.riskTier === 'tier1-high').length;
  const s2b = slice.reduce((n, s) => n + s.hotspots.filter((h) => h.stage === 2 && h.batchable).length, 0);
  const guards = extractLineCapGuards(slice, compact);
  const auditDepth = tier1Count > 0 ? 'deep-r1-r6' : 'fast-batch-r1-r6';

  if (compact) {
    return {
      shardId,
      executionOrder,
      auditDepth,
      writeMutex: 'exclusive-to-files',
      fileCount: exclusiveWriteFiles.length,
      files: exclusiveWriteFiles,
      fileTriage: { counts: { confirmedDefects: confirmedDefectFiles.length, untriagedHotspots: untriagedHotspotFiles.length, semanticOnly: semanticCheckOnlyFiles.length }, ...(confirmedDefectFiles.length > 0 ? { confirmedDefectFiles } : {}), ...(untriagedHotspotFiles.length > 0 && untriagedHotspotFiles.length < exclusiveWriteFiles.length ? { untriagedHotspotFiles } : {}) },
      ...(compactRo.length > 0 ? { readOnlyContextFiles: compactRo } : {}),
      activeFocusAreas: computeActiveFocusAreas(slice),
      ...(s2b >= 5 ? { stage2BatchableCount: s2b } : {}),
      ...(guards.length > 0 ? { refactoringLineCapGuards: guards } : {}),
      slices: formatCompactSlices(slice, includeLow)
    };
  }
  return {
    shardId,
    executionOrder,
    auditDepth,
    surfaceGroup,
    fileCount: exclusiveWriteFiles.length,
    files: exclusiveWriteFiles,
    exclusiveWriteFiles,
    readOnlyContextFiles,
    fileTriage,
    activeFocusAreas: computeActiveFocusAreas(slice),
    staticHotspotFileCount: staticFiles,
    semanticOnlyFileCount: slice.length - staticFiles,
    stage2BatchableCount: s2b,
    refactoringLineCapGuards: guards,
    fileDetails: slice
  };
}

export function buildDisjointShards(scannedFiles, maxPerShard = 5, compact = false, includeLow = false, options = {}) {
  const repoRoot = options.repoRoot ? path.resolve(options.repoRoot) : null;
  const sharedReadOnlyFiles = (options.sharedReadOnlyFiles || []).filter((rel) =>
    !repoRoot || (fs.existsSync(path.join(repoRoot, rel)) && fs.statSync(path.join(repoRoot, rel)).isFile())
  );
  const maxParallelShards = options.maxParallelShards || CATALOG.maxParallelStage12Shards || 4;
  const stage0Cap = Math.max(4, maxPerShard);
  const active = scannedFiles.filter((f) => {
    if (repoRoot && (!fs.existsSync(path.join(repoRoot, f.file)) || !fs.statSync(path.join(repoRoot, f.file)).isFile())) return false;
    return f.needsShardDispatch !== undefined
      ? Boolean(f.needsShardDispatch)
      : ((compact && !includeLow) ? f.hotspots.some((h) => h.severity !== 'low') : f.hotspots.length > 0);
  });

  // Reserve shard-0-shared strictly for Stage-0 architectural shells (<= stage0Cap files); overflow & leaf UI tweaks shard in parallel!
  const sharedGroup = [];
  const regularItems = [];
  for (const item of active) {
    if (sharedGroup.length < stage0Cap && isStage0ArchitecturalTarget(item)) sharedGroup.push(item);
    else regularItems.push(item);
  }
  const shards = [];
  const compactBaseRo = sharedReadOnlyFiles.length <= 3
    ? sharedReadOnlyFiles
    : [...sharedReadOnlyFiles.slice(0, 2), `... (+${sharedReadOnlyFiles.length - 2} shared hooks/docs)`];

  if (sharedGroup.length > 0) {
    shards.push(buildShardRecord('shard-0-shared', 'pre-parallel-stage-0', 'shared-primitives', sharedGroup, sharedReadOnlyFiles, compactBaseRo, compact, includeLow));
  }

  if (regularItems.length > 0) {
    const effectiveMax = Math.max(maxPerShard, Math.ceil(regularItems.length / maxParallelShards));
    const sorted = [...regularItems].sort((a, b) => {
      const rankA = a.riskTier === 'tier1-high' ? 0 : 1;
      const rankB = b.riskTier === 'tier1-high' ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return a.file < b.file ? -1 : (a.file > b.file ? 1 : 0);
    });

    const numBuckets = Math.min(maxParallelShards, Math.ceil(sorted.length / effectiveMax));
    const buckets = Array.from({ length: numBuckets }, () => []);
    const byDir = new Map();
    for (const item of sorted) {
      const dir = path.posix.dirname(item.file) || 'root';
      if (!byDir.has(dir)) byDir.set(dir, []);
      byDir.get(dir).push(item);
    }
    for (const [, dirItems] of byDir.entries()) {
      let targetIdx = 0;
      for (let b = 1; b < buckets.length; b++) if (buckets[b].length < buckets[targetIdx].length) targetIdx = b;
      if (buckets[targetIdx].length + dirItems.length <= effectiveMax) {
        buckets[targetIdx].push(...dirItems);
      } else {
        for (const it of dirItems) {
          let smallest = 0;
          for (let b = 1; b < buckets.length; b++) if (buckets[b].length < buckets[smallest].length) smallest = b;
          buckets[smallest].push(it);
        }
      }
    }

    const stage0Paths = sharedGroup.map((s) => s.file);
    const fullRoContext = [...new Set([...stage0Paths, ...sharedReadOnlyFiles])];
    // Symbolic reference "@shard-0-shared" eliminates repeating Stage-0 file arrays across every parallel shard in --compact!
    const compactRoRefs = [...(sharedGroup.length > 0 ? ['@shard-0-shared'] : []), ...compactBaseRo];
    let idx = 1;
    for (const b of buckets) {
      if (b.length === 0) continue;
      const dirs = [...new Set(b.map((x) => path.posix.dirname(x.file) || 'root'))].slice(0, 4).join(' + ');
      shards.push(buildShardRecord(`shard-${idx++}`, 'parallel', dirs, b, fullRoContext, compactRoRefs, compact, includeLow));
    }
  }
  const seenWrites = new Set();
  for (const sh of shards) {
    for (const f of (sh.exclusiveWriteFiles || sh.files)) {
      if (seenWrites.has(f)) throw new Error(`Write-mutex violation: ${f} assigned to multiple shards`);
      seenWrites.add(f);
    }
  }
  return shards;
}

export function serializePayloadWithBudget(payload, isCompact) {
  let serialized = JSON.stringify(payload, null, 2);
  if (!isCompact || Buffer.byteLength(serialized, 'utf8') <= 8500) return serialized;
  for (const k of ['entityRenderers', 'tabAndViewSwitchers', 'formsAndDirtyCandidates', 'asyncDataViews', 'unobservedDynamicLayouts']) {
    if (payload.structuralMap[k].length > 3) payload.structuralMap[k] = [...payload.structuralMap[k].slice(0, 2), `... (+${payload.structuralMap[k].length - 2} more)`];
  }
  for (const sh of payload.shards) {
    if (Array.isArray(sh.slices) && sh.slices.length > 3) sh.slices = [...sh.slices.slice(0, 2), `... (+${sh.slices.length - 2} more; run richContextCommand)`];
  }
  payload.compactSlicesTrimmedToPreventHarnessTruncation = true;
  serialized = JSON.stringify(payload, null, 2);
  if (Buffer.byteLength(serialized, 'utf8') > 10200) serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, 'utf8') > 10000) {
    for (const sh of payload.shards) {
      if (Array.isArray(sh.files) && sh.files.length > 5) {
        sh.omittedWriteFileCount = sh.files.length - 5;
        sh.files = sh.files.slice(0, 5);
      }
    }
    serialized = JSON.stringify(payload);
  }
  return serialized;
}
