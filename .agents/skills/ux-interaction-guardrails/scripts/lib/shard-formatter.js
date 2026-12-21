import path from 'node:path';
import { CATALOG } from './catalog.js';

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
  const semanticCleanBatch = [];
  for (const sf of fileSlice) {
    const ruleOrder = [];
    const byRule = new Map();
    for (const h of sf.hotspots) {
      if (!includeLow && h.severity === 'low') continue;
      if (!byRule.has(h.rule)) {
        byRule.set(h.rule, []);
        ruleOrder.push(h.rule);
      }
      byRule.get(h.rule).push(h);
    }
    if (ruleOrder.length === 0) {
      if (sf.recordedOpenIssue) {
        out.push(`${sf.file}:1-${sf.lineCount} [SEMANTIC_AUDIT|R1-R6] Open: ${sf.recordedOpenIssue.slice(0, 80)}`);
      } else {
        semanticCleanBatch.push(`${path.posix.basename(sf.file)}:1-${sf.lineCount}`);
      }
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
  if (semanticCleanBatch.length === 1 && fileSlice.length === 1) {
    const only = fileSlice[0];
    out.push(`${only.file}:1-${only.lineCount} [SEMANTIC_AUDIT|R1-R6|${(only.semanticSurfaceTags || ['view']).join('+')}]`);
  } else if (semanticCleanBatch.length > 0) {
    out.push(`[SEMANTIC_AUDIT|R1-R6] Full 6-gate rubric & ledger sign-off required on: ${semanticCleanBatch.join(', ')}`);
  }
  return out;
}

function extractLineCapGuards(fileSlice) {
  return fileSlice.map((s) => s.lineCapGuard).filter(Boolean);
}

function buildShardRecord(shardId, executionOrder, surfaceGroup, slice, compact, includeLow) {
  const staticFiles = slice.filter((s) => s.dispatchReason === 'static-hotspots').length;
  const s0 = slice.reduce((n, s) => n + s.hotspots.filter((h) => h.stage === 0).length, 0);
  const s1 = slice.reduce((n, s) => n + s.hotspots.filter((h) => h.stage === 1).length, 0);
  const s2b = slice.reduce((n, s) => n + s.hotspots.filter((h) => h.stage === 2 && h.batchable).length, 0);
  const s2s = slice.reduce((n, s) => n + s.hotspots.filter((h) => h.stage === 2 && !h.batchable).length, 0);
  const guards = extractLineCapGuards(slice);
  if (compact) {
    return {
      shardId,
      executionOrder,
      files: slice.map((s) => s.file),
      activeFocusAreas: computeActiveFocusAreas(slice),
      ...(s2b >= 5 ? { stage2BatchableCount: s2b } : {}),
      ...(guards.length > 0 ? { refactoringLineCapGuards: guards } : {}),
      slices: formatCompactSlices(slice, includeLow)
    };
  }
  return {
    shardId,
    executionOrder,
    surfaceGroup,
    files: slice.map((s) => s.file),
    activeFocusAreas: computeActiveFocusAreas(slice),
    staticHotspotFileCount: staticFiles,
    semanticOnlyFileCount: slice.length - staticFiles,
    stage0HotspotCount: s0,
    stage1HotspotCount: s1,
    stage2BatchableCount: s2b,
    stage2SemanticCount: s2s,
    refactoringLineCapGuards: guards,
    fileDetails: slice
  };
}

export function buildDisjointShards(scannedFiles, maxPerShard = 5, compact = false, includeLow = false) {
  const active = scannedFiles.filter((f) =>
    f.needsShardDispatch !== undefined
      ? Boolean(f.needsShardDispatch)
      : ((compact && !includeLow) ? f.hotspots.some((h) => h.severity !== 'low') : f.hotspots.length > 0)
  );
  // Adaptively scale shard size (up to 8) on large initial baseline sweeps so compact JSON stays <12KB
  const effectiveMax = active.length > 40 && maxPerShard <= 5 ? 8 : maxPerShard;

  const sharedGroup = [];
  const byDir = new Map();
  for (const item of active) {
    if (/(?:^|\/)(?:ui|common|shared|primitives)\//.test(item.file)) {
      sharedGroup.push(item);
      continue;
    }
    const groupKey = path.posix.dirname(item.file) || 'root';
    if (!byDir.has(groupKey)) byDir.set(groupKey, []);
    byDir.get(groupKey).push(item);
  }

  const shards = [];
  for (let i = 0; i < sharedGroup.length; i += effectiveMax) {
    const slice = sharedGroup.slice(i, i + effectiveMax);
    shards.push(buildShardRecord(`shard-0-shared-${Math.floor(i / effectiveMax) + 1}`, 'pre-parallel-if-props-change', 'shared-primitives', slice, compact, includeLow));
  }

  let idx = 1;
  let bucket = [];
  let bucketGroups = new Set();
  const flushBucket = () => {
    if (bucket.length === 0) return;
    shards.push(buildShardRecord(`shard-${idx++}`, 'parallel', [...bucketGroups].join(' + '), bucket, compact, includeLow));
    bucket = [];
    bucketGroups = new Set();
  };

  for (const [groupKey, items] of [...byDir.entries()].sort((a, b) => (a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0)))) {
    if (items.length > effectiveMax) {
      flushBucket();
      for (let i = 0; i < items.length; i += effectiveMax) {
        bucket = items.slice(i, i + effectiveMax);
        bucketGroups = new Set([groupKey]);
        flushBucket();
      }
    } else {
      if (bucket.length + items.length > effectiveMax) flushBucket();
      bucket.push(...items);
      bucketGroups.add(groupKey);
    }
  }
  flushBucket();
  return shards;
}
