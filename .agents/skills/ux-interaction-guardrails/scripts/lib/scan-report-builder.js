import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, SKILL_VERSION, SETS, resolveCliCommand } from './catalog.js';
import { isTargetUiFile, walkUiFiles, resolveGitChangedFiles, inspectBaselineGuidelines, buildSubagentPromptBrief } from './fs-and-baseline.js';
import { scanUrlSyncHooks } from './baseline-and-route-hooks.js';
import { buildUrlHookPseudoScannedFiles } from './line-and-surface-probes.js';
import { scanFile } from './file-scanner.js';
import { applyCrossFileEntityClustering } from './entity-cluster.js';
import { buildDisjointShards, serializePayloadWithBudget } from './shard-formatter.js';
import { loadAuditLedger, applyLedgerToScannedFiles, loadPinnedShardPlan, savePinnedShardPlan } from './audit-ledger.js';
import { detectSharedWriteResources } from './shared-write-and-schema.js';
import { buildProportionalBrowserPlan } from './session-and-fastpath.js';
import { buildInteractivePromptPlan } from './shard-context-builder.js';

export function executeScanAndSerialize(opts) {
  const {
    args, filesIdx, sinceIdx, shardIdx, maxShardsIdx,
    isChanged, isCompact, includeLow, strictTitles, forceRescan, deepAll,
    repoRoot, targetPath, cfgPath, profileExists, profileMigrationAlert, profile, cssVars
  } = opts;

  let scanMode = 'full';
  let uiFiles = [];
  if (filesIdx !== -1 && args[filesIdx + 1]) {
    scanMode = 'incremental-files';
    uiFiles = args[filesIdx + 1].split(',').map((s) => {
      const p1 = path.resolve(process.cwd(), s.trim());
      return fs.existsSync(p1) ? p1 : path.resolve(repoRoot, s.trim());
    }).filter((f) => fs.existsSync(f) && fs.statSync(f).isFile() && isTargetUiFile(f));
  } else if (sinceIdx !== -1 && args[sinceIdx + 1]) {
    scanMode = `incremental-since:${args[sinceIdx + 1]}`;
    uiFiles = resolveGitChangedFiles(repoRoot, args[sinceIdx + 1]);
  } else if (isChanged) {
    scanMode = 'incremental-changed';
    uiFiles = resolveGitChangedFiles(repoRoot, null);
  } else {
    uiFiles = walkUiFiles(targetPath);
  }

  const baselineStatus = inspectBaselineGuidelines(repoRoot);
  const shardSize = shardIdx !== -1 && args[shardIdx + 1] ? Number(args[shardIdx + 1]) : (profile.shardMaxFiles || 5);
  const maxParallelShards = maxShardsIdx !== -1 && args[maxShardsIdx + 1] ? Math.max(1, Number(args[maxShardsIdx + 1])) : (CATALOG.maxParallelStage12Shards || 4);
  const scanned = uiFiles.map((f) => scanFile(f, repoRoot, profile, { strictTitles, includeLow, cssVars }));
  const entityViewClusters = applyCrossFileEntityClustering(scanned, profile).filter((cl) =>
    Array.isArray(cl.occurrences) && cl.occurrences.every((occ) => occ?.file && fs.existsSync(path.join(repoRoot, occ.file)))
  );
  const allHooks = scanUrlSyncHooks(repoRoot, profile.sourceRoots);
  const relTargetPrefix = path.relative(repoRoot, targetPath).replace(/\\/g, '/');
  const urlSyncHooks = ((!relTargetPrefix || relTargetPrefix.startsWith('..')) ? allHooks : allHooks.filter((h) => h.startsWith(relTargetPrefix)))
    .filter((h) => fs.existsSync(path.join(repoRoot, h.split(':')[0])));
  scanned.push(...buildUrlHookPseudoScannedFiles(urlSyncHooks, scanned, repoRoot, profile));
  const ledger = loadAuditLedger(repoRoot);

  // [#5] Respect existing valid SHA-1 PASS ledger entries on all runs unless explicit --force-rescan!
  const auditLedger = applyLedgerToScannedFiles(scanned, urlSyncHooks, repoRoot, ledger, {
    forceRescan,
    includeLow,
    compact: isCompact,
    deepAll
  });
  const structuralMap = { urlSyncHooks, entityRenderers: [], tabAndViewSwitchers: [], formsAndDirtyCandidates: [], asyncDataViews: [], unobservedDynamicLayouts: [] };
  const ruleCounts = {}, severityCounts = { high: 0, medium: 0, low: 0 }, lowByRule = {}, lowByFile = [];
  const opticalCoverage = { interactiveControlsTotal: 0, staticallyEvaluated: 0, exemptGhostOrMedia: 0, unresolvableRuntimeOrCssVar: 0, staticCoveragePct: 100 };
  let totalHotspots = 0, decorativeMicroBadges = 0, touchesLayoutOrResize = scanMode === 'full', hasProgrammaticTouchRisk = false;
  for (const sf of scanned) {
    decorativeMicroBadges += sf.decorativeMicroBadgeCount || 0;
    if (sf.programmaticTouchRisk) hasProgrammaticTouchRisk = true;
    if (sf.opticalStats) {
      opticalCoverage.interactiveControlsTotal += sf.opticalStats.interactiveControlsTotal || 0;
      opticalCoverage.staticallyEvaluated += sf.opticalStats.staticallyEvaluated || 0;
      opticalCoverage.exemptGhostOrMedia += sf.opticalStats.exemptGhostOrMedia || 0;
      opticalCoverage.unresolvableRuntimeOrCssVar += sf.opticalStats.unresolvableRuntimeOrCssVar || 0;
    }

    if (sf.structuralSignals) {
      for (const k of ['entityRenderers', 'tabAndViewSwitchers', 'formsAndDirtyCandidates', 'asyncDataViews', 'unobservedDynamicLayouts']) {
        structuralMap[k].push(...(sf.structuralSignals[k] || []));
      }

      if (sf.structuralSignals.unobservedDynamicLayouts.length > 0) touchesLayoutOrResize = true;
      delete sf.structuralSignals;
    }

    let fileLowCount = 0;
    for (const h of sf.hotspots) {
      ruleCounts[h.rule] = (ruleCounts[h.rule] || 0) + 1;
      const sev = h.severity || 'medium';
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
      totalHotspots += 1;
      if (sev === 'low') { lowByRule[h.rule] = (lowByRule[h.rule] || 0) + 1; fileLowCount += 1; }
      if (SETS.layoutTriggerRules.has(h.rule)) touchesLayoutOrResize = true;
    }

    if (fileLowCount > 0) lowByFile.push({ file: sf.file, count: fileLowCount });
  }

  const nonExemptControls = opticalCoverage.staticallyEvaluated + opticalCoverage.unresolvableRuntimeOrCssVar;
  opticalCoverage.staticCoveragePct = nonExemptControls > 0 ? Math.round((opticalCoverage.staticallyEvaluated / nonExemptControls) * 100) : 100;
  const hasTailwind = Boolean(profile?.uiLibraries?.includes('tailwindcss'));
  const isAntdCssInJs = profile?.techStack?.uiStylingSystem === 'antd-css-in-js';
  const r6DegradedToDom = (!hasTailwind && !isAntdCssInJs) || opticalCoverage.staticCoveragePct < 35;
  opticalCoverage.r6StaticMode = r6DegradedToDom ? 'DEGRADED_NON_TAILWIND_REQUIRES_DOM' : (isAntdCssInJs && !hasTailwind ? 'ANTD_V5_TOKEN_SEMANTIC' : 'TAILWIND_STATIC_COMPOSITED');

  if (isAntdCssInJs && !hasTailwind && !r6DegradedToDom && opticalCoverage.unresolvableRuntimeOrCssVar === 0) {
    opticalCoverage.boundaryNote = `AntD v5 semantic tokens statically evaluated (${opticalCoverage.staticCoveragePct}%); run parallel subagent --dom-only check if custom ConfigProvider token overrides exist.`;
  } else if (r6DegradedToDom || opticalCoverage.unresolvableRuntimeOrCssVar > 0) {
    opticalCoverage.boundaryNote = r6DegradedToDom
      ? `Non-Tailwind / CSS-in-JS project (staticCoveragePct=${opticalCoverage.staticCoveragePct}%): R6 static contrast regexes cannot verify rendered theme tokens; run parallel subagent --dom-only getComputedStyle check!`
      : `${opticalCoverage.unresolvableRuntimeOrCssVar} controls use runtime CSS-in-JS/CSS vars; recommend parallel subagent --dom-only check.`;
  }

  if (isCompact) {
    for (const k of ['entityRenderers', 'tabAndViewSwitchers', 'formsAndDirtyCandidates', 'asyncDataViews', 'unobservedDynamicLayouts']) {
      if (structuralMap[k].length > 8) structuralMap[k] = [...structuralMap[k].slice(0, 8), `... (+${structuralMap[k].length - 8} more)`];
    }
  }
  lowByFile.sort((a, b) => (b.count - a.count) || (a.file < b.file ? -1 : (a.file > b.file ? 1 : 0)));
  const isFullRootScan = scanMode === 'full' && path.resolve(targetPath) === path.resolve(repoRoot);
  const existingPinned = isFullRootScan ? loadPinnedShardPlan(repoRoot) : null;
  const scannedByRel = new Map(scanned.map((s) => [s.file, s]));
  let shards = null, pinnedShardPlanMeta = null;
  if (existingPinned?.shards && !forceRescan) {
    const pinnedList = Object.values(existingPinned.shards);
    const allExist = pinnedList.every((ps) => (ps.exclusiveWriteFiles || []).every((rel) => fs.existsSync(path.join(repoRoot, rel))));
    if (allExist) {
      shards = pinnedList.map((ps) => {
        const files = ps.exclusiveWriteFiles || [];
        const hotspotSlices = {};
        let hotspotCount = 0;
        for (const rel of files) {
          const sf = scannedByRel.get(rel);
          const hs = (sf?.hotspots || []).filter((h) => includeLow || h.severity !== 'low');
          hotspotCount += hs.length;
          if (hs.length > 0) hotspotSlices[rel] = isCompact ? hs.map((h) => `${h.lines} [${h.severity}|${h.rule}]${h.anchor ? ' @' + h.anchor : ''}`) : hs;
        }
        return {
          shardId: ps.shardId, executionOrder: ps.executionOrder, auditDepth: ps.auditDepth,
          writeMutex: 'exclusive-to-files', exclusiveWriteFiles: files, readOnlyContextFiles: ps.readOnlyContextFiles || [],
          files, ...(ps.fileTriage ? { fileTriage: ps.fileTriage } : {}), hotspotCount, hotspotSlices
        };
      });
      pinnedShardPlanMeta = { active: true, planId: existingPinned.planId || null, sessionMode: existingPinned.sessionMode || ledger?.activeSessionMode || null, path: '.ux/shard-plan.json' };
    }
  }
  if (!shards) {
    const actionableScanned = (ledger?.activeSessionMode === 'refactor' && !forceRescan) ? scanned.filter((sf) => sf.needsShardDispatch) : scanned;
    shards = buildDisjointShards(actionableScanned, shardSize, isCompact, includeLow, {
      repoRoot, maxParallelShards,
      sharedReadOnlyFiles: [...(baselineStatus.exists && baselineStatus.path ? [baselineStatus.path] : []), ...urlSyncHooks.map((h) => h.split(':')[0])]
    });
    if (existingPinned && forceRescan && isFullRootScan) {
      savePinnedShardPlan(repoRoot, shards, detectSharedWriteResources(repoRoot, profile.sourceRoots), ledger?.activeSessionMode || null);
      const refreshed = loadPinnedShardPlan(repoRoot);
      pinnedShardPlanMeta = { active: true, refreshedByForceRescan: true, planId: refreshed?.planId || null, path: '.ux/shard-plan.json' };
    }
  }
  const uxCliCmd = resolveCliCommand(repoRoot, 'ux-scan.js');
  for (const sh of shards) {
    sh.richContextCommand = `${uxCliCmd} --shard-context ${sh.shardId}`;
  }

  const liveResizeEligible = Boolean(profile.hasBrowserE2E && touchesLayoutOrResize);
  const crossRouteParityEligible = Boolean(profile.hasBrowserE2E && entityViewClusters.length > 0);
  const briefObj = buildSubagentPromptBrief(repoRoot, profile, { r6DegradedToDom });
  const payload = {
    skillVersion: SKILL_VERSION,
    repoRoot,
    outputFormat: isCompact ? 'compact' : 'full',
    scanMode,
    ...(isCompact ? { rubricGates: 'R1-R6' } : { mandatoryRubric6: CATALOG.mandatoryRubric6 }),
    interactivePromptPlan: buildInteractivePromptPlan(profileExists, profile, baselineStatus, auditLedger),
    subagentPromptBrief: briefObj.text,
    subagentPromptBriefMeta: briefObj.meta,
    ...(profileMigrationAlert ? { profileMigrationAlert } : {}),
    opticalCoverage,
    auditLedger,
    techStack: profile.techStack || null,
    baselineStatus,
    stage0Recommended: Boolean(entityViewClusters.length > 0 || auditLedger.pendingUrlSyncHooks.length > 0 || structuralMap.tabAndViewSwitchers.some((s) => s.includes('localUrlSync=false'))),
    stage3IndependentJudgeRecommended: Boolean(shards.reduce((n, sh) => n + sh.files.length, 0) >= (CATALOG.judgeMinModifiedFiles || 2) || entityViewClusters.length > 0),
    liveResizeBrowserCheckRecommended: Boolean(hasProgrammaticTouchRisk || r6DegradedToDom || opticalCoverage.staticCoveragePct < 75),
    browserVerificationPlan: buildProportionalBrowserPlan({
      profile, scanned, repoRoot, formsAndDirtyCandidates: structuralMap.formsAndDirtyCandidates,
      shards, hasProgrammaticTouchRisk, r6DegradedToDom, staticCoveragePct: opticalCoverage.staticCoveragePct,
      liveResizeEligible, crossRouteParityEligible, entityClusterCount: entityViewClusters.length
    }),
    entityViewClusters,
    structuralMap,
    profileLoadedFrom: profileExists ? cfgPath : 'dynamic-in-memory-probe',
    themePolarity: profile.themePolarity,
    desktopOnlyTouchExempt: Boolean(profile.desktopOnlyTouchExempt),
    sharedWriteFiles: detectSharedWriteResources(repoRoot, profile.sourceRoots),
    qualityGates: profile.qualityGates,
    complexityCaps: { soft: profile.componentLinesSoftCap || 400, hard: profile.componentLinesHardCap || 700 },
    summary: {
      totalFilesScanned: uiFiles.length,
      filesWithHotspots: scanned.filter((s) => s.hotspots.length > 0).length,
      filesQueuedInShards: shards.reduce((n, sh) => n + sh.files.length, 0),
      tier3StaticCleanSkipped: auditLedger.staticCleanTier3SkippedCount,
      verifiedUnchangedSkipped: auditLedger.verifiedUnchangedCount,
      totalHotspots,
      severityCounts,
      parallelShardCount: shards.length,
      maxParallelStage12Shards: maxParallelShards,
      ruleCounts
    },
    lowSeveritySummary: (isCompact && severityCounts.low === 0 && decorativeMicroBadges === 0)
      ? { totalLowHotspots: 0, decorativeMicroBadgesOmitted: 0 }
      : {
          omittedFromCompactSlices: Boolean(isCompact && !includeLow),
          totalLowHotspots: severityCounts.low,
          decorativeMicroBadgesOmitted: includeLow ? 0 : decorativeMicroBadges,
          byRule: lowByRule,
          topFiles: lowByFile.slice(0, 8).map((x) => `${x.file} (${x.count})`)
        },
    ...(pinnedShardPlanMeta ? { pinnedShardPlan: pinnedShardPlanMeta } : {}),
    shards,
    eofSentinel: 'UX_SCAN_COMPLETE'
  };

  return serializePayloadWithBudget(payload, isCompact);
}

export function formatConvergenceSummary(report) {
  const topBlockingFiles = report.converged ? [] : [
    ...(report.unresolvedStatic || []).map((x) => `${x.file} (G1:${x.hotspots?.[0] || 'hotspot'})`),
    ...(report.unverifiedFiles || []).map((x) => `${x.file} (G2:${x.reason})`),
    ...(report.openIssueFiles || []).map((x) => `${x.file} (G3:OPEN_ISSUES)`),
    ...(report.missingJudgeFiles || []).map((f) => `${f} (G4:missing-judge)`)
  ].slice(0, 5);

  return {
    converged: report.converged,
    mode: report.mode,
    judgeTier: report.judgeTier || 'not-required',
    judgeSubagentSaved: Boolean(report.judgeSubagentSaved),
    verificationTier: report.verificationTier,
    r6ContrastVerificationStatus: report.r6ContrastVerificationStatus,
    blockingGates: report.blockingGates,
    counts: {
      unresolvedStatic: report.unresolvedStaticFileCount,
      unverifiedSurfaces: report.unverifiedSurfaceCount,
      openIssues: report.openSemanticIssueFileCount,
      sessionModified: report.modifiedFileCount,
      missingJudge: report.missingJudgeSignoffCount
    },
    dispositionBreakdown: report.dispositionBreakdown,
    ...(topBlockingFiles.length > 0 ? { topBlockingFiles } : {}),
    ...(report.judgeDispatchPrompt ? { judgeDispatchPrompt: report.judgeDispatchPrompt } : {}),
    ...(Array.isArray(report.remediationCommands) && report.remediationCommands.length > 0 ? { remediationCommands: report.remediationCommands.slice(0, 2) } : {})
  };
}
