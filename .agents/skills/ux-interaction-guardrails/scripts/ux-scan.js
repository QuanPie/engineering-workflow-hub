#!/usr/bin/env node
/**
 * ux-scan.js - Modular zero-dependency Node.js UX scanner, optical contrast analyzer,
 * 6-gate rubric sharder & dual-lock SHA-1 audit/judge ledger.
 */

import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, SKILL_VERSION, SETS } from './lib/catalog.js';
import {
  findRepoRoot,
  inspectBaselineGuidelines,
  syncBaselineHeaderVersionIfSafe,
  readJsonSafe,
  isTargetUiFile,
  walkUiFiles,
  resolveGitChangedFiles,
  scanUrlSyncHooks
} from './lib/fs-and-baseline.js';
import { probeEnvironment, loadOrMigrateProfile } from './lib/env-probe.js';
import { loadProjectCssVarColors } from './lib/color-contrast.js';
import { scanFile } from './lib/file-scanner.js';
import { applyCrossFileEntityClustering } from './lib/entity-cluster.js';
import { buildDisjointShards } from './lib/shard-formatter.js';
import {
  loadAuditLedger,
  applyLedgerToScannedFiles,
  markFilesInLedger,
  verifyConvergence
} from './lib/audit-ledger.js';

const HELP_TEXT = `ux-scan (v${SKILL_VERSION}) - Modular UX Scanner, Optical Contrast Engine & Convergence Ledger

Usage:
  node scripts/ux-scan.js --probe [projectRoot] [--out .ux/env-profile.json]
  node scripts/ux-scan.js [targetDirOrFile] [--config .ux/env-profile.json] --compact [--force-rescan]
  node scripts/ux-scan.js --changed | --since <ref> | --files a.tsx,b.tsx --compact
  node scripts/ux-scan.js --mark-audited a.tsx,b.tsx [--modified] [--notes "..."] [--allow-exception "<reason>"]
  node scripts/ux-scan.js --mark-judge-pass a.tsx,b.tsx [--notes "Independent git-diff review PASS"]
  node scripts/ux-scan.js --mark-open c.tsx --notes "R2: tag click jumps page"
  node scripts/ux-scan.js --verify-convergence [targetDir] [--modified-files a.tsx,b.tsx] [--audit-only]

Options:
  --probe [dir]              Probe techStack/polarity/caps & write .ux/env-profile.json (scans are read-only by default!)
  --sync-profile             Explicitly allow writing updated .ux/env-profile.json & ux-guidelines.md version header
  --compact                  Emit <12KB full-line-list slices + semantic shards + auditLedger (Agent default; 0 disk writes)
  --force-rescan             Ignore prior PASS entries in .ux/audit-ledger.json and re-audit all interactive surfaces
  --mark-audited <csv>       Record SHA-1 PASS sign-off (blocks if static hotspots remain unless --allow-exception)
  --modified                 Flag with --mark-audited when those files were edited in Mode A (triggers Judge gate at >=2 files)
  --allow-exception <reason> Sign off verified architectural exceptions (>=12 chars) without disabling rules globally
  --mark-judge-pass <csv>    Record independent Final Judge SHA-1 verification after git-diff review
  --mark-open <csv>          Record SHA-1 OPEN_ISSUES findings in Mode B read-only audits
  --notes <text>             Summary note attached to ledger sign-off
  --verify-convergence       Stage 3 full-scope gate: requires 0 static + 0 unaudited + Judge sign-off when >=2 files modified
  --modified-files <csv>     Explicitly pass Mode A modified file list to --verify-convergence (augments git status detection)
  --skip-judge               Bypass independent Judge gate on --verify-convergence ONLY when user explicitly requested
  --audit-only               Pair with --verify-convergence in Mode B read-only audits
  --include-low              Include low-severity decorative micro-badges in hotspots
  --full-json                Emit full nested fileDetails JSON
  -h, --help                 Show this help message and exit
`;

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(HELP_TEXT);
    return;
  }

  const probeIdx = args.indexOf('--probe');
  const outIdx = args.indexOf('--out');
  const cfgIdx = args.indexOf('--config');
  const shardIdx = args.indexOf('--shard-size');
  const sinceIdx = args.indexOf('--since');
  const filesIdx = args.indexOf('--files');
  const markAuditedIdx = args.indexOf('--mark-audited');
  const markJudgeIdx = args.indexOf('--mark-judge-pass');
  const markOpenIdx = args.indexOf('--mark-open');
  const allowExcIdx = args.indexOf('--allow-exception');
  const notesIdx = args.indexOf('--notes');
  const modFilesIdx = args.indexOf('--modified-files');

  const isVerifyConv = args.includes('--verify-convergence');
  const isAuditOnly = args.includes('--audit-only');
  const isSkipJudge = args.includes('--skip-judge');
  const isMarkModified = args.includes('--modified');
  const isSyncProfile = args.includes('--sync-profile');
  const isChanged = args.includes('--changed');
  const strictTitles = args.includes('--strict-titles');
  const forceRescan = args.includes('--force-rescan');
  const isCompact = args.includes('--compact') && !args.includes('--full-json');
  const includeLow = args.includes('--include-low');

  const explicitCfg = cfgIdx !== -1 && args[cfgIdx + 1] ? path.resolve(args[cfgIdx + 1]) : null;

  if (probeIdx !== -1) {
    const nextArg = args[probeIdx + 1];
    const startDir = (nextArg && !nextArg.startsWith('--')) ? nextArg : process.cwd();
    const repoRoot = findRepoRoot(startDir, explicitCfg);
    const outPath = outIdx !== -1 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]) : path.join(repoRoot, '.ux', 'env-profile.json');
    syncBaselineHeaderVersionIfSafe(repoRoot);
    const existing = fs.existsSync(outPath) ? readJsonSafe(outPath) : null;
    const profile = probeEnvironment(repoRoot, existing?.ruleOverrides || null);
    if (Array.isArray(existing?.projectConventions) && existing.projectConventions.length > 0) profile.projectConventions = existing.projectConventions;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({ savedProfilePath: outPath, repoRoot, baselineStatus: inspectBaselineGuidelines(repoRoot), profile }, null, 2));
    return;
  }

  const valueFlagIndices = new Set([
    outIdx, cfgIdx, shardIdx, sinceIdx, filesIdx,
    markAuditedIdx, markJudgeIdx, markOpenIdx, allowExcIdx, notesIdx, modFilesIdx
  ].filter((x) => x !== -1));
  const positional = args.filter((a, idx) => !a.startsWith('--') && ![...valueFlagIndices].some((vIdx) => idx === vIdx + 1));
  const targetPath = path.resolve(positional[0] || process.cwd());
  const repoRoot = findRepoRoot(targetPath, explicitCfg);
  const cfgPath = explicitCfg || path.join(repoRoot, '.ux', 'env-profile.json');

  // Read-only by default! Writes to disk ONLY if --sync-profile was explicitly requested
  const profile = loadOrMigrateProfile(cfgPath, repoRoot, { allowWrite: isSyncProfile });

  if (markAuditedIdx !== -1 || markJudgeIdx !== -1 || markOpenIdx !== -1) {
    const csvArg = markAuditedIdx !== -1 ? args[markAuditedIdx + 1] : (markJudgeIdx !== -1 ? args[markJudgeIdx + 1] : args[markOpenIdx + 1]);
    const status = markOpenIdx !== -1 ? 'OPEN_ISSUES' : 'PASS';
    const res = markFilesInLedger(repoRoot, profile, csvArg, status, {
      notes: notesIdx !== -1 && args[notesIdx + 1] ? args[notesIdx + 1] : '',
      allowException: allowExcIdx !== -1 ? (args[allowExcIdx + 1] || '') : undefined,
      isJudgeSignoff: markJudgeIdx !== -1,
      markModified: isMarkModified
    });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(2);
    return;
  }

  const cssVars = loadProjectCssVarColors(repoRoot, profile.sourceRoots);

  if (isVerifyConv) {
    const allUi = walkUiFiles(targetPath);
    const scannedAll = allUi.map((f) => scanFile(f, repoRoot, profile, { strictTitles, includeLow, cssVars }));
    applyCrossFileEntityClustering(scannedAll);
    const hooks = scanUrlSyncHooks(repoRoot, profile.sourceRoots);
    const ledger = loadAuditLedger(repoRoot);
    const report = verifyConvergence(scannedAll, hooks, repoRoot, ledger, {
      auditOnly: isAuditOnly,
      skipJudge: isSkipJudge,
      explicitModifiedCsv: modFilesIdx !== -1 && args[modFilesIdx + 1] ? args[modFilesIdx + 1] : ''
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.converged) process.exit(2);
    return;
  }

  let scanMode = 'full';
  let uiFiles = [];
  if (filesIdx !== -1 && args[filesIdx + 1]) {
    scanMode = 'incremental-files';
    uiFiles = args[filesIdx + 1].split(',').map((s) => {
      const p1 = path.resolve(process.cwd(), s.trim());
      return fs.existsSync(p1) ? p1 : path.resolve(repoRoot, s.trim());
    }).filter((f) => fs.existsSync(f) && isTargetUiFile(f));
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
  const scanned = uiFiles.map((f) => scanFile(f, repoRoot, profile, { strictTitles, includeLow, cssVars }));
  const entityViewClusters = applyCrossFileEntityClustering(scanned);
  const allHooks = scanUrlSyncHooks(repoRoot, profile.sourceRoots);
  const relTargetPrefix = path.relative(repoRoot, targetPath).replace(/\\/g, '/');
  const urlSyncHooks = (!relTargetPrefix || relTargetPrefix.startsWith('..'))
    ? allHooks
    : allHooks.filter((h) => h.startsWith(relTargetPrefix));

  const ledger = loadAuditLedger(repoRoot);
  const auditLedger = applyLedgerToScannedFiles(scanned, urlSyncHooks, repoRoot, ledger, {
    forceRescan: forceRescan || scanMode === 'incremental-files',
    includeLow,
    compact: isCompact
  });

  const structuralMap = {
    urlSyncHooks,
    entityRenderers: [],
    tabAndViewSwitchers: [],
    formsAndDirtyCandidates: [],
    asyncDataViews: [],
    unobservedDynamicLayouts: []
  };

  const ruleCounts = {};
  const severityCounts = { high: 0, medium: 0, low: 0 };
  const lowByRule = {};
  const lowByFile = [];
  let totalHotspots = 0;
  let decorativeMicroBadges = 0;
  let touchesLayoutOrResize = scanMode === 'full';

  for (const sf of scanned) {
    decorativeMicroBadges += sf.decorativeMicroBadgeCount || 0;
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
      if (sev === 'low') {
        lowByRule[h.rule] = (lowByRule[h.rule] || 0) + 1;
        fileLowCount += 1;
      }
      if (SETS.layoutTriggerRules.has(h.rule)) touchesLayoutOrResize = true;
    }
    if (fileLowCount > 0) lowByFile.push({ file: sf.file, count: fileLowCount });
  }

  if (isCompact) {
    for (const k of ['entityRenderers', 'tabAndViewSwitchers', 'formsAndDirtyCandidates', 'asyncDataViews', 'unobservedDynamicLayouts']) {
      if (structuralMap[k].length > 15) {
        structuralMap[k] = [...structuralMap[k].slice(0, 15), `... (+${structuralMap[k].length - 15} more; all queued in shards)`];
      }
    }
  }
  lowByFile.sort((a, b) => (b.count - a.count) || (a.file < b.file ? -1 : (a.file > b.file ? 1 : 0)));

  const shards = buildDisjointShards(scanned, shardSize, isCompact, includeLow);
  const liveResizeEligible = Boolean(profile.hasBrowserE2E && touchesLayoutOrResize);
  const crossRouteParityEligible = Boolean(profile.hasBrowserE2E && entityViewClusters.length > 0);

  console.log(JSON.stringify({
    skillVersion: SKILL_VERSION,
    repoRoot,
    outputFormat: isCompact ? 'compact' : 'full',
    scanMode,
    ...(isCompact ? { rubricGates: 'R1-R6' } : { mandatoryRubric6: CATALOG.mandatoryRubric6 }),
    auditLedger,
    techStack: profile.techStack || null,
    baselineStatus,
    stage0Recommended: Boolean(entityViewClusters.length > 0 || auditLedger.pendingUrlSyncHooks.length > 0 || structuralMap.tabAndViewSwitchers.some((s) => s.includes('localUrlSync=false'))),
    stage3IndependentJudgeRecommended: Boolean(shards.reduce((n, sh) => n + sh.files.length, 0) >= (CATALOG.judgeMinModifiedFiles || 2) || entityViewClusters.length > 0),
    liveResizeBrowserCheckRecommended: false,
    browserVerificationPlan: {
      optInRequired: true,
      defaultPolicy: profile.browserVerificationPolicy || 'skip-by-default',
      eligible: Boolean(liveResizeEligible || crossRouteParityEligible),
      liveResizeCandidate: liveResizeEligible,
      crossRouteEntityParityCandidate: crossRouteParityEligible,
      entityClusterCount: entityViewClusters.length
    },
    entityViewClusters,
    structuralMap,
    profileLoadedFrom: fs.existsSync(cfgPath) ? cfgPath : 'dynamic-in-memory-probe',
    themePolarity: profile.themePolarity,
    desktopOnlyTouchExempt: Boolean(profile.desktopOnlyTouchExempt),
    qualityGates: profile.qualityGates,
    complexityCaps: { soft: profile.componentLinesSoftCap || 400, hard: profile.componentLinesHardCap || 700 },
    summary: {
      totalFilesScanned: uiFiles.length,
      filesWithHotspots: scanned.filter((s) => s.hotspots.length > 0).length,
      filesQueuedInShards: shards.reduce((n, sh) => n + sh.files.length, 0),
      verifiedUnchangedSkipped: auditLedger.verifiedUnchangedCount,
      totalHotspots,
      severityCounts,
      parallelShardCount: shards.length,
      ruleCounts
    },
    lowSeveritySummary: {
      omittedFromCompactSlices: Boolean(isCompact && !includeLow),
      totalLowHotspots: severityCounts.low,
      decorativeMicroBadgesOmitted: includeLow ? 0 : decorativeMicroBadges,
      byRule: lowByRule,
      topFiles: lowByFile.slice(0, 10).map((x) => `${x.file} (${x.count})`)
    },
    shards
  }, null, 2));
}

main();
