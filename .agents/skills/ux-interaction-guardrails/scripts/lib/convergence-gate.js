import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, resolveCliCommand, isSharedPrimitivePath } from './catalog.js';
import { resolveGitChangedFiles } from './fs-and-baseline.js';
import { classifyFileRiskTier, hashFileShort, isResolvedStatus, isExceptionLikeStatus, extractInheritedRuleDispositions, loadPinnedShardPlan } from './audit-ledger.js';
import { isDedicatedUrlSyncHookPath } from './line-and-surface-probes.js';
import { detectSharedWriteResources } from './shared-write-and-schema.js';
import { checkLocaleKeySymmetry, buildFinalJudgeDispatchPrompt } from './locale-symmetry-and-prompts.js';
import { classifySessionDiffForLiteJudge } from './gate-and-verdict-ops.js';
import { inspectSessionSideEffectsAndDirectives } from './session-diff-and-directives.js';

export function verifyConvergence(scannedFiles, urlSyncHooks, repoRoot, ledger, options = {}) {
  const auditOnly = Boolean(options.auditOnly || options.mode === 'audit');
  const skipJudge = Boolean(options.skipJudge);
  const deepAll = Boolean(options.deepAll);
  const browserVerified = Boolean(options.browserVerified || ledger?.lastBrowserVerification?.passed);
  const browserVerifiedBy = options.browserVerified ? 'cli-flag' : (ledger?.lastBrowserVerification?.actor || null);
  const profile = options.profile || null;
  const absRoot = path.resolve(repoRoot);
  const entries = ledger?.entries || {};
  const sessionBaselineHashes = ledger?.sessionBaselineHashes || {};
  const hasSessionBaseline = Object.keys(sessionBaselineHashes).length > 0;
  const unresolvedStatic = [];
  const unverifiedFiles = [];
  const openIssueFiles = [];
  const deferredDebtFiles = [];
  const dispositionBreakdown = { pass: 0, passWithScopedDispositions: 0, tier3StaticClean: 0, falsePositive: 0, archException: 0, deferred: 0, openIssues: 0 };
  const opticalTotals = { interactiveControlsTotal: 0, staticallyEvaluated: 0, unresolvableRuntimeOrCssVar: 0 };
  const scannedSet = new Set(scannedFiles.map((s) => s.file));
  const currentHashMap = new Map();
  for (const sf of scannedFiles) {
    if (sf.opticalStats) {
      opticalTotals.interactiveControlsTotal += sf.opticalStats.interactiveControlsTotal || 0;
      opticalTotals.staticallyEvaluated += sf.opticalStats.staticallyEvaluated || 0;
      opticalTotals.unresolvableRuntimeOrCssVar += sf.opticalStats.unresolvableRuntimeOrCssVar || 0;
    }
    currentHashMap.set(sf.file, sf.fileHash);
    const entry = entries[sf.file];
    const sameHash = Boolean(entry && entry.fileHash === sf.fileHash && entry.rubricVersion === CATALOG.rubricVersion);
    const hasTypedDisposition = Boolean(sameHash && isExceptionLikeStatus(entry.status) && (entry.dispositionReason || entry.exceptionReason || '').length >= 10);
    const intentionalCrossDensitySigned = Boolean(sameHash && isResolvedStatus(entry.status) && (entry.notes || '').trim().length >= 6);
    const inheritedDisps = extractInheritedRuleDispositions(entry);
    const blocking = hasTypedDisposition ? [] : sf.hotspots.filter((h) => {
      if (h.severity === 'low') return false;
      if (h.rule === 'CROSS_FILE_ENTITY_CARD_DRIFT' && h.severity === 'medium' && intentionalCrossDensitySigned) return false;
      const priorRuleDisp = inheritedDisps[h.rule] || inheritedDisps['*'];
      if (priorRuleDisp && String(priorRuleDisp.reason || '').length >= 10) return false;
      return true;
    });
    if (blocking.length > 0) {
      unresolvedStatic.push({ file: sf.file, hotspots: blocking.map((b) => `${b.lines} [${b.severity}|${b.rule}]`) });
    }
    const riskTier = classifyFileRiskTier(sf, blocking.length > 0, deepAll);
    if (riskTier === 'tier3-low-static-clean' && blocking.length === 0) {
      dispositionBreakdown.tier3StaticClean += 1;
      continue;
    }
    if (!sameHash) {
      const staleRubric = Boolean(entry && entry.fileHash === sf.fileHash && entry.rubricVersion !== CATALOG.rubricVersion);
      unverifiedFiles.push({ file: sf.file, riskTier, reason: staleRubric ? `rubric-upgraded-${entry.rubricVersion}-to-${CATALOG.rubricVersion}` : (entry ? 'modified-after-signoff' : 'never-audited') });
    } else if (entry.status === 'OPEN_ISSUES') {
      dispositionBreakdown.openIssues += 1;
      openIssueFiles.push({ file: sf.file, notes: entry.notes });
    } else if (entry.status === 'FALSE_POSITIVE') {
      dispositionBreakdown.falsePositive += 1;
    } else if (entry.status === 'DEFERRED') {
      dispositionBreakdown.deferred += 1;
      deferredDebtFiles.push({ file: sf.file, reason: entry.dispositionReason || entry.exceptionReason || entry.notes });
    } else if (entry.status === 'ARCH_EXCEPTION' || entry.status === 'PASS_WITH_EXCEPTION') {
      dispositionBreakdown.archException += 1;
    } else {
      dispositionBreakdown.pass += 1;
      if (entry.hasScopedDispositions || (entry.ruleDispositions && Object.keys(entry.ruleDispositions).length > 0)) dispositionBreakdown.passWithScopedDispositions += 1;
    }
  }

  const pinnedPlan = loadPinnedShardPlan(absRoot);
  const pinnedWriteSet = pinnedPlan?.shards ? new Set(Object.values(pinnedPlan.shards).flatMap((s) => s.exclusiveWriteFiles || [])) : null;
  for (const hookStr of (urlSyncHooks || [])) {
    if (hookStr.startsWith('...')) continue;
    const hookRel = hookStr.split(':')[0];
    if (scannedSet.has(hookRel)) continue;
    const fullHook = path.join(absRoot, hookRel);
    if (!fs.existsSync(fullHook) || !fs.statSync(fullHook).isFile()) continue;
    const hHash = hashFileShort(fullHook);
    currentHashMap.set(hookRel, hHash);
    const entry = entries[hookRel];
    const modifiedInSess = Boolean((hasSessionBaseline && sessionBaselineHashes[hookRel] && sessionBaselineHashes[hookRel] !== hHash) || entry?.modifiedInSession);
    // [#8] Read-only context utility files (e.g. appUtils.ts, or non-UI hooks outside pinned exclusiveWriteFiles with 0 edits/defects) NEVER block G2!
    if (!modifiedInSess && entry?.status !== 'OPEN_ISSUES' && (!isDedicatedUrlSyncHookPath(hookRel) || (pinnedWriteSet && !pinnedWriteSet.has(hookRel)))) continue;
    const sameHash = Boolean(entry && entry.fileHash === hHash && entry.rubricVersion === CATALOG.rubricVersion);
    if (!sameHash) unverifiedFiles.push({ file: hookRel, riskTier: 'tier1-high', reason: entry ? 'modified-after-signoff' : 'never-audited-url-hook' });
    else if (entry.status === 'OPEN_ISSUES') { dispositionBreakdown.openIssues += 1; openIssueFiles.push({ file: hookRel, notes: entry.notes }); }
    else dispositionBreakdown.pass += 1;
  }

  // [P1 #4] Strict Hash-Diff Session Accounting: when sessionBaselineHashes exists, ONLY actual SHA-1 disk diffs count!
  const scopedRelFilter = typeof options.scopedRelFilter === 'function' ? options.scopedRelFilter : null;
  const allGitDirtyRel = resolveGitChangedFiles(absRoot, null)
    .map((absF) => path.relative(absRoot, absF).replace(/\\/g, '/'))
    .filter((rel) => currentHashMap.has(rel) && (!scopedRelFilter || scopedRelFilter(rel)));

  const anyExplicitSessionFlag = [...currentHashMap.keys()].some((rel) => Boolean(entries[rel]?.modifiedInSession));
  const sessionModifiedSet = new Set();
  let preExistingDirtyGitExcludedCount = 0;

  const allGitDirtySet = new Set(allGitDirtyRel);
  const preDirtyBaselineSet = new Set(Array.isArray(ledger?.preExistingGitDirtyFiles) ? ledger.preExistingGitDirtyFiles : []);
  if (hasSessionBaseline) {
    for (const [rel, curH] of currentHashMap.entries()) {
      if (scopedRelFilter && !scopedRelFilter(rel)) continue;
      const baseH = sessionBaselineHashes[rel];
      if (baseH) { if (baseH !== curH) sessionModifiedSet.add(rel); }
      else if ((allGitDirtySet.has(rel) && !preDirtyBaselineSet.has(rel) && (!pinnedWriteSet || pinnedWriteSet.has(rel))) || Boolean(entries[rel]?.modifiedInSession)) sessionModifiedSet.add(rel);
    }
    for (const gitRel of allGitDirtyRel) { if (!sessionModifiedSet.has(gitRel)) preExistingDirtyGitExcludedCount += 1; }
  } else if (anyExplicitSessionFlag || pinnedWriteSet) {
    for (const [rel, curH] of currentHashMap.entries()) {
      if (scopedRelFilter && !scopedRelFilter(rel)) continue;
      const e = entries[rel];
      const inActiveScope = !pinnedWriteSet || pinnedWriteSet.has(rel);
      if (e?.modifiedInSession || (e?.initialSeenHash && e.initialSeenHash !== curH) || (inActiveScope && allGitDirtySet.has(rel) && !preDirtyBaselineSet.has(rel) && !anyExplicitSessionFlag)) {
        sessionModifiedSet.add(rel);
      }
    }
    for (const gitRel of allGitDirtyRel) { if (!sessionModifiedSet.has(gitRel)) preExistingDirtyGitExcludedCount += 1; }
  } else {
    for (const gitRel of allGitDirtyRel) sessionModifiedSet.add(gitRel);
  }

  if (typeof options.explicitModifiedCsv === 'string' && options.explicitModifiedCsv.trim()) {
    for (const raw of options.explicitModifiedCsv.split(',').map((s) => s.trim()).filter(Boolean)) {
      const absF = fs.existsSync(path.resolve(process.cwd(), raw)) ? path.resolve(process.cwd(), raw) : path.resolve(absRoot, raw);
      const rel = path.relative(absRoot, absF).replace(/\\/g, '/');
      if (currentHashMap.has(rel)) sessionModifiedSet.add(rel);
    }
  }

  const modifiedFiles = [...sessionModifiedSet].sort();
  const minJudgeFiles = CATALOG.judgeMinModifiedFiles || 2;
  const requireFullJudge = Boolean(options.requireFullJudge);
  const rawJudgeCandidates = (!auditOnly && !skipJudge && modifiedFiles.length >= minJudgeFiles)
    ? modifiedFiles.filter((rel) => !(entries[rel] && entries[rel].judgeHash === currentHashMap.get(rel)))
    : [];
  const gatesG1ToG3Clean = unresolvedStatic.length === 0 && unverifiedFiles.length === 0 && openIssueFiles.length === 0;
  const liteCheck = (!auditOnly && !skipJudge && !requireFullJudge && rawJudgeCandidates.length > 0)
    ? classifySessionDiffForLiteJudge(absRoot, rawJudgeCandidates, entries, gatesG1ToG3Clean)
    : { eligibleForLiteJudge: false };
  const anyFastPathApproved = modifiedFiles.some((rel) => entries[rel]?.judgeHash === currentHashMap.get(rel) && entries[rel]?.judgeAutoApprovedBy === 'prescribed-fix-fast-path');
  const judgeSubagentSaved = Boolean(liteCheck.eligibleForLiteJudge || (rawJudgeCandidates.length === 0 && anyFastPathApproved));
  const judgeTier = (auditOnly || modifiedFiles.length < minJudgeFiles)
    ? 'not-required'
    : (skipJudge ? 'skipped-by-flag' : (liteCheck.eligibleForLiteJudge ? 'lite-mechanical-auto' : (rawJudgeCandidates.length === 0 && anyFastPathApproved ? 'prescribed-fix-fast-path' : 'full-semantic-subagent')));
  const judgeRequired = !auditOnly && !skipJudge && modifiedFiles.length >= minJudgeFiles && !judgeSubagentSaved;
  const missingJudgeFiles = judgeSubagentSaved ? [] : rawJudgeCandidates;
  const alreadyJudgedCount = modifiedFiles.length - missingJudgeFiles.length;
  const sharedChangedAfterJudge = missingJudgeFiles.some((rel) => isSharedPrimitivePath(rel)) && alreadyJudgedCount > 0;
  const rejudgeScope = missingJudgeFiles.length === 0 ? 'none' : ((alreadyJudgedCount === 0 || sharedChangedAfterJudge) ? 'full-diff' : 'scoped-delta');

  const blockingGates = [];
  const remediationCommands = [];
  if (!auditOnly && unresolvedStatic.length > 0) {
    blockingGates.push(`G1_UNRESOLVED_STATIC (${unresolvedStatic.length} files)`);
    remediationCommands.push(`Fix static hotspots or stamp typed disposition on: ${unresolvedStatic.slice(0, 5).map((u) => u.file).join(',')}`);
  }
  if (unverifiedFiles.length > 0) {
    const hasStaleRubric = unverifiedFiles.some((u) => u.reason.startsWith('rubric-upgraded-'));
    blockingGates.push(`G2_UNAUDITED_TIER1_TIER2_SURFACES (${unverifiedFiles.length} files)`);
    if (hasStaleRubric) remediationCommands.push(`${resolveCliCommand(absRoot, 'ux-scan.js')} --migrate-ledger`);
    remediationCommands.push(`${resolveCliCommand(absRoot, 'ux-scan.js')} --verdicts-file .ux/verdicts.json  # or --mark-audited ${unverifiedFiles.slice(0, 6).map((u) => u.file).join(',')}`);
  }
  if (!auditOnly && openIssueFiles.length > 0) {
    blockingGates.push(`G3_OPEN_SEMANTIC_ISSUES (${openIssueFiles.length} files)`);
    remediationCommands.push(`Resolve OPEN_ISSUES or defer explicitly (--mark-deferred) on: ${openIssueFiles.slice(0, 5).map((u) => u.file).join(',')}`);
  }
  const localeCheck = !auditOnly ? checkLocaleKeySymmetry(absRoot, detectSharedWriteResources(absRoot, profile?.sourceRoots), { ledger, strictPreexistingLocales: options.strictPreexistingLocales }) : { symmetric: true, asymmetricFiles: [] };
  if (!auditOnly && !localeCheck.symmetric) {
    const dupCount = localeCheck.duplicateKeyFiles?.length || 0;
    blockingGates.push(`G5_I18N_LOCALE_ASYMMETRY (${localeCheck.asymmetricFiles.length} missing-key files${dupCount ? `, ${dupCount} duplicate-key files` : ''})`);
    remediationCommands.push(`Run ${resolveCliCommand(absRoot, 'ux-scan.js')} --merge-shared-writes after syncing newly introduced keys: ${localeCheck.asymmetricFiles.map((a) => `${a.localeFile} missing [${(a.newlyIntroducedMissingKeys || a.missingKeys).slice(0, 5).join(',')}]`).join(' ; ')}`);
  }
  const sideEffects = (!auditOnly && !options.allowDirectiveEdits) ? inspectSessionSideEffectsAndDirectives(absRoot, ledger, pinnedPlan) : { clean: true, directiveTamperFindings: [], undeclaredOutOfScopeEdits: [] };
  if (!sideEffects.clean) {
    blockingGates.push(`G6_SIDE_EFFECT_OR_DIRECTIVE_TAMPER (${sideEffects.directiveTamperFindings.length} directive edit(s), ${sideEffects.undeclaredOutOfScopeEdits.length} out-of-scope edit(s))`);
    remediationCommands.push(`Restore deleted eslint-disable/@ts-expect-error comments or sign off intentional Lead edits via ${resolveCliCommand(absRoot, 'ux-scan.js')} --lead-fix <file> (or --allow-directive-edits).`);
  }
  const judgeDispatchPrompt = (!auditOnly && missingJudgeFiles.length > 0)
    ? buildFinalJudgeDispatchPrompt(absRoot, missingJudgeFiles, rejudgeScope)
    : null;
  if (judgeDispatchPrompt) {
    blockingGates.push(`G4_MISSING_FINAL_JUDGE (${missingJudgeFiles.length}/${modifiedFiles.length} session-modified files; scope=${rejudgeScope})`);
    remediationCommands.push(`Dispatch Final Judge using report.judgeDispatchPrompt (Judge MUST run --validate-verdicts .ux/verdicts-judge.json), then Lead commits: ${resolveCliCommand(absRoot, 'ux-scan.js')} --verdicts-file .ux/verdicts-judge.json`);
  }

  const converged = blockingGates.length === 0;
  if (!converged) {
    process.stderr.write(`[UX-CONVERGENCE BLOCKED] mode=${auditOnly ? 'audit' : 'refactor'} | blockingGates=${blockingGates.join(' ; ')}\n`);
    for (const cmd of remediationCommands) process.stderr.write(`  -> ${cmd}\n`);
  }

  const nonExemptOpt = opticalTotals.staticallyEvaluated + opticalTotals.unresolvableRuntimeOrCssVar;
  const staticCovPct = nonExemptOpt > 0 ? Math.round((opticalTotals.staticallyEvaluated / nonExemptOpt) * 100) : 100;
  const hasTailwind = Boolean(profile?.uiLibraries?.includes('tailwindcss'));
  const isAntdTokenEngine = profile?.techStack?.uiStylingSystem === 'antd-css-in-js';
  const r6DegradedNonTailwind = (!hasTailwind && !isAntdTokenEngine) || staticCovPct < 35;

  const verificationTier = browserVerified ? 'STATIC_SEMANTIC_AND_LIVE_BROWSER' : 'STATIC_AND_SEMANTIC_ONLY';
  const r6ContrastVerificationStatus = browserVerified
    ? 'VERIFIED_VIA_DOM_COMPUTED_STYLE'
    : (r6DegradedNonTailwind ? `DEGRADED_UNVERIFIED_NON_TAILWIND (staticCoveragePct=${staticCovPct}%; DOM --dom-only required)` : (isAntdTokenEngine && !hasTailwind ? `ANTD_V5_TOKEN_SEMANTIC (${staticCovPct}% token coverage; DOM --dom-only recommended for custom ConfigProvider overrides)` : `STATIC_COMPOSITED (${staticCovPct}% coverage)`));

  const unverifiedBehavioralBoundaries = browserVerified ? [] : [
    'Runtime form/state-machine side effects (e.g. programmatic setFieldsValue dirty triggers, async race states)',
    'Framework runtime props & virtualized canvas/grid interactions (AG Grid cell editors, graph node drag/zoom)',
    ...(r6DegradedNonTailwind || opticalTotals.unresolvableRuntimeOrCssVar > 0
      ? [`R6 Rendered Contrast on CSS-in-JS / AntD theme tokens / CSS variables (${opticalTotals.unresolvableRuntimeOrCssVar} controls; status=${r6ContrastVerificationStatus})`]
      : [])
  ];

  return {
    mode: auditOnly ? 'audit-only' : 'refactor-zero-defect',
    gateContract: auditOnly
      ? 'Mode B (audit): exits 0 when 100% of Tier-1/Tier-2 surfaces are recorded in ledger.'
      : 'Mode A (refactor): exits 0 only when G1(static=0) + G2(unaudited Tier1/2=0) + G3(openIssues=0) + G4(Final Judge on >=2 session-modified files) all pass.',
    converged,
    ...(!localeCheck.symmetric || localeCheck.preExistingDebtRatcheted ? { localeSymmetry: localeCheck } : {}),
    ...(!sideEffects.clean ? { sideEffects } : {}),
    verificationTier,
    ...(browserVerifiedBy ? { browserVerifiedBy } : {}),
    r6ContrastVerificationStatus,
    ...(unverifiedBehavioralBoundaries.length > 0 ? {
      capabilityBoundaryNotice: `[STATIC_ONLY] Static & code-reading rubric converged, but live browser verification was skipped${r6DegradedNonTailwind ? ' and R6 static Tailwind coverage is <35% (CSS-in-JS project)' : ''}; do NOT claim runtime behavioral or rendered CSS-in-JS contrast perfection.`,
      unverifiedBehavioralBoundaries
    } : {}),
    blockingGates,
    ...(remediationCommands.length > 0 ? { remediationCommands } : {}),
    dispositionBreakdown,
    ...(deferredDebtFiles.length > 0 ? { deferredDebtFiles } : {}),
    modifiedFileCount: modifiedFiles.length,
    modifiedFileAccounting: {
      sessionModifiedFileCount: modifiedFiles.length, preExistingDirtyGitExcludedCount, totalGitWorkingTreeDirtyCount: allGitDirtyRel.length,
      accountingSource: hasSessionBaseline ? 'session-baseline-diff' : (anyExplicitSessionFlag ? 'ledger-modified-flag' : 'git-working-tree-fallback')
    },
    judgeTier,
    judgeSubagentSaved,
    judgeGateRequired: judgeRequired,
    judgeMinModifiedFiles: minJudgeFiles,
    rejudgeScope,
    missingJudgeSignoffCount: missingJudgeFiles.length,
    unresolvedStaticFileCount: unresolvedStatic.length,
    unverifiedSurfaceCount: unverifiedFiles.length,
    openSemanticIssueFileCount: openIssueFiles.length,
    ...(missingJudgeFiles.length > 0 ? { missingJudgeFiles, judgeDispatchPrompt } : {}),
    unresolvedStatic,
    unverifiedFiles,
    openIssueFiles
  };
}
