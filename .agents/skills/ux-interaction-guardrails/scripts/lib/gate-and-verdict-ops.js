import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getGitHeadState, runOnCleanHeadArchiveIfDirty, extractHotspotArray } from './shared-write-and-schema.js';
import { readJsonSafe, walkUiFiles, findExecutableOnPath } from './fs-and-baseline.js';
import { parseLintAndTypeCounts, resolveDirectTypeScriptInvocation } from './semantic-anchors-and-idioms.js';
import { resolveSafeWorkspaceQualityGate } from './shared-write-mergers.js';
import { probeEnvironment } from './env-probe.js';
import { resolveShardPlanPath, savePinnedShardPlan, loadPinnedShardPlan, saveAuditLedger, hashFileShort } from './ledger-io-and-triage.js';
import { STATUS_PRECEDENCE, normalizeVerdictStatus, resolveUnifiedReason } from './catalog.js';

export { normalizeVerdictStatus, resolveShardPlanPath, savePinnedShardPlan, loadPinnedShardPlan };

const MECHANICAL_VALUE_RULES = new Set(['SUB_12PX_READABLE', 'SUB_12PX_BADGE', 'MOBILE_SUB_16PX_INPUT', 'EM_FONT_UNIT', 'CJK_TIGHT_LINE_HEIGHT', 'THEME_LOW_CONTRAST_TEXT', 'THEME_LOW_CONTRAST_CONTROL_BORDER', 'SURFACE_CAMOUFLAGE_CONTROL', 'SEMANTIC_COLOR_POLARITY_CLASH', 'EXCESS_ELEVATION_SHADOW', 'MODAL_SHADOW_TOKEN_DRIFT', 'SPIN_MISSING_DELAY', 'LIST_IMAGE_MISSING_LAZY_DECODE', 'LOOP_EXPENSIVE_VISUAL_EFFECT']);

export function deduplicateVerdictItems(items, repoRoot) {
  const absRoot = path.resolve(repoRoot);
  const byFile = new Map();
  for (const it of items) {
    if (!it || !it.file) continue;
    const absF = fs.existsSync(path.resolve(process.cwd(), it.file)) ? path.resolve(process.cwd(), it.file) : path.resolve(absRoot, it.file);
    const rel = path.relative(absRoot, absF).replace(/\\/g, '/');
    if (!byFile.has(rel)) byFile.set(rel, { file: rel, shardEntries: [], judgeEntries: [] });
    const bucket = byFile.get(rel);
    const hArr = extractHotspotArray(it);
    const hNorms = hArr.map((hd) => normalizeVerdictStatus(hd?.disposition ?? hd?.status ?? 'FALSE_POSITIVE'));
    const hasConfirmedHotspot = hNorms.includes('OPEN_ISSUES');
    const allNonDefectOrDeferred = hNorms.length > 0 && !hasConfirmedHotspot && hNorms.every((s) => ['FALSE_POSITIVE', 'ARCH_EXCEPTION', 'DEFERRED'].includes(s));
    const rawOut = it.outcome ?? it.status ?? (hasConfirmedHotspot ? 'CONFIRMED_DEFECT' : 'CLEAN');
    let normSt = normalizeVerdictStatus(rawOut);
    if (normSt === 'PASS' && hasConfirmedHotspot && !it.modified) normSt = 'OPEN_ISSUES';
    if (normSt === 'OPEN_ISSUES' && allNonDefectOrDeferred && !it.prescribedFix) normSt = hNorms.includes('DEFERRED') ? 'DEFERRED' : 'FALSE_POSITIVE';
    if (normSt === 'JUDGE_FAIL' && it.prescribedFix?.prescribedFromHash && fs.existsSync(absF) && hashFileShort(absF) !== it.prescribedFix.prescribedFromHash) continue;
    const isJudge = Boolean(it.judgePass || normSt === 'JUDGE_PASS' || it.actor === 'final-judge');
    if (isJudge && normSt === 'JUDGE_PASS') bucket.judgeEntries.push(it);
    else { bucket.shardEntries.push({ ...it, normSt }); if (it.judgePass) bucket.judgeEntries.push(it); }
  }
  const mergedItems = [], deduplicatedConflicts = [];
  for (const [rel, bucket] of byFile.entries()) {
    if (bucket.shardEntries.length > 0) {
      const seenStatuses = [...new Set(bucket.shardEntries.map((e) => e.normSt))];
      const sorted = [...bucket.shardEntries].sort((a, b) => (STATUS_PRECEDENCE[b.normSt] || 0) - (STATUS_PRECEDENCE[a.normSt] || 0));
      const winner = sorted[0];
      const rulesFixed = [...new Set(bucket.shardEntries.flatMap((e) => Array.isArray(e.rulesFixed) ? e.rulesFixed : []))];
      const modified = bucket.shardEntries.some((e) => Boolean(e.modified));
      const notesList = [...new Set(bucket.shardEntries.map((e) => resolveUnifiedReason(e)).filter(Boolean))];
      const isExcWin = ['FALSE_POSITIVE', 'ARCH_EXCEPTION', 'DEFERRED'].includes(winner.normSt);
      const reasons = bucket.shardEntries.map((e) => isExcWin ? resolveUnifiedReason(e) : String(e.dispositionReason || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length);
      if (bucket.shardEntries.length > 1) {
        deduplicatedConflicts.push({
          file: rel, duplicateCount: bucket.shardEntries.length, statusesSeen: seenStatuses, resolvedStatus: winner.normSt,
          resolutionRule: seenStatuses.length > 1 ? 'defect-preserving-precedence (OPEN_ISSUES > DEFERRED > ARCH_EXCEPTION > FALSE_POSITIVE > PASS)' : 'identical-status-merged'
        });
      }
      mergedItems.push({
        file: rel, status: winner.normSt === 'JUDGE_FAIL' ? 'OPEN_ISSUES' : winner.normSt, clearJudgeSignoff: winner.normSt === 'JUDGE_FAIL',
        disposedRules: [...new Set(bucket.shardEntries.flatMap((e) => Array.isArray(e.rules) ? e.rules : (e.rule ? [e.rule] : [])))],
        hotspotDispositions: bucket.shardEntries.flatMap((e) => extractHotspotArray(e)),
        prescribedFix: bucket.shardEntries.map((e) => e.prescribedFix).find((pf) => pf && typeof pf === 'object') || null,
        browserEvidence: bucket.shardEntries.map((e) => e.browserEvidence).find((be) => be && typeof be === 'object') || null,
        actor: winner.normSt === 'JUDGE_FAIL' ? 'final-judge' : 'lead-batch',
        isJudgeSignoff: false, rulesFixed, modified, notes: notesList.join(' ; ').slice(0, 180), dispositionReason: reasons[0] || ''
      });
    }
    if (bucket.judgeEntries.length > 0) mergedItems.push({ file: rel, status: 'PASS', actor: 'final-judge', isJudgeSignoff: true, rulesFixed: [], modified: false, notes: [...new Set(bucket.judgeEntries.map((e) => String(e.notes || e.summary || '').trim()).filter(Boolean))].join(' ; ') || 'Final Judge verified diff against R1-R6', dispositionReason: '' });
  }
  return { mergedItems, deduplicatedConflicts };
}

function isPureMechanicalFileDiff(absRoot, rel, entry) {
  if (!entry || entry.status !== 'PASS') return false;
  if (Array.isArray(entry.rulesResolved) && entry.rulesResolved.length > 0 && !entry.rulesResolved.every((r) => MECHANICAL_VALUE_RULES.has(r))) return false;
  let diffOut = '';
  try { diffOut = execFileSync('git', ['diff', '-U0', 'HEAD', '--', rel], { cwd: absRoot, encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { return false; }
  if (!diffOut.trim()) return false;
  const minusLines = [], plusLines = [];
  for (const ln of diffOut.split(/\r?\n/)) {
    if (ln.startsWith('---') || ln.startsWith('+++') || ln.startsWith('@@')) continue;
    if (ln.startsWith('-')) minusLines.push(ln.slice(1));
    else if (ln.startsWith('+')) plusLines.push(ln.slice(1));
  }
  if (minusLines.length === 0 || plusLines.length === 0 || Math.abs(plusLines.length - minusLines.length) > 2 || plusLines.length > 10) return false;
  const behavioralRe = /\b(?:useState|useEffect|useMemo|useCallback|useRef|useBlocker|onValuesChange|onFieldsChange|setFieldsValue|addEventListener|pushState|replaceState|popstate|Modal\.confirm|fetch|useQuery)\b/;
  const stripMechanicalTokens = (s) => s
    .replace(/className=(["'`])[\s\S]*?\1/g, 'className=""').replace(/#[0-9a-fA-F]{3,8}\b/g, '#HEX')
    .replace(/\btoken\.[A-Za-z0-9_]+/g, 'token.X').replace(/\bfontSize\s*:\s*[^,}\n]+/g, 'fontSize:X')
    .replace(/\btype=["'](?:primary|default|dashed|text|link)["']/g, 'type="X"').replace(/\bdelay=\{\s*\d+\s*\}/g, '')
    .replace(/\b(?:loading|decoding)=["'][a-z]+["']/g, '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < Math.max(minusLines.length, plusLines.length); i++) {
    if (behavioralRe.test(minusLines[i] || '') !== behavioralRe.test(plusLines[i] || '')) return false;
  }
  const tags = (arr) => (arr.join('\n').match(/<\/?[A-Za-z][A-Za-z0-9._:-]*/g) || []).join(',');
  if (tags(minusLines) !== tags(plusLines)) return false;
  return minusLines.map(stripMechanicalTokens).join('|') === plusLines.map(stripMechanicalTokens).join('|');
}

export function classifySessionDiffForLiteJudge(absRoot, modifiedFiles, entries, gatesClean) {
  if (!gatesClean || modifiedFiles.length === 0) return { eligibleForLiteJudge: false, reason: 'gates-not-clean-or-no-edits' };
  for (const rel of modifiedFiles) {
    if (!isPureMechanicalFileDiff(absRoot, rel, entries[rel])) return { eligibleForLiteJudge: false, firstNonMechanicalFile: rel, reason: 'structural-or-behavioral-diff-requires-full-judge' };
  }
  return { eligibleForLiteJudge: true, mechanicalFileCount: modifiedFiles.length, reason: 'all-diffs-verified-pure-value-token-substitutions' };
}

export function resolveQualityGateTimeoutMs(absRoot, profile, explicitMs = null) {
  const exp = Number(explicitMs);
  if (Number.isFinite(exp) && exp >= 50) return Math.round(exp);
  const cfg = Number(profile?.qualityGateTimeoutMs);
  if (Number.isFinite(cfg) && cfg >= 1000) return Math.round(cfg);
  const fileCount = Number(profile?.estimatedSourceFileCount) || walkUiFiles(absRoot, 1200).length;
  return Math.min(240000, Math.max(45000, 30000 + fileCount * 350));
}

const ALLOWED_GATE_BINS = new Set(['npm', 'pnpm', 'yarn', 'bun', 'npx', 'node', 'tsc', 'eslint', 'biome', 'vue-tsc']);

function sanitizeRuntimeGateCmd(absRoot, cmdStr) {
  const clean = String(cmdStr || '').replace(/(?:^|\s)(?:--fix(?!-dry-run)|--write|-w)\b/g, '').replace(/\s+/g, ' ').trim();
  const m = clean.match(/^(npm|pnpm|yarn|bun)(?:\s+(?:--cwd|--dir|--prefix)\s+([^\s]+))?(?:\s+run)?\s+([A-Za-z0-9:_-]+)$/);
  if (!m) return { effectiveCmd: clean, sanitized: clean !== String(cmdStr || '').trim() };
  const [, pm, subDir = '', scriptName] = m;
  if (scriptName === 'exec' || scriptName === 'x' || scriptName === 'tsc') return { effectiveCmd: clean, sanitized: false };
  const pkg = readJsonSafe(path.join(absRoot, subDir, 'package.json'));
  if (!pkg?.scripts?.[scriptName]) return { effectiveCmd: clean, sanitized: false };
  const safe = resolveSafeWorkspaceQualityGate(pm, subDir, scriptName, pkg.scripts);
  return safe?.cmd ? { effectiveCmd: safe.cmd, sanitized: Boolean(safe.sanitized) } : { effectiveCmd: '', skippedMutatingFormatter: true };
}

function runSingleGateCmd(execDir, cmdStr, timeoutMs, rootWithNodeModules = execDir, dryCheckOnly = false) {
  const san = sanitizeRuntimeGateCmd(execDir, cmdStr);
  if (san.skippedMutatingFormatter) return { cmd: cmdStr, skipped: true, reason: 'mutating-formatter-skipped' };
  const directTsc = resolveDirectTypeScriptInvocation(execDir, rootWithNodeModules, san.effectiveCmd);
  const parts = san.effectiveCmd.split(/\s+/).filter(Boolean);
  if (!directTsc && (parts.length === 0 || !ALLOWED_GATE_BINS.has(parts[0]))) return { cmd: cmdStr, skipped: true, reason: `disallowed-or-empty-binary:${parts[0] || 'empty'}` };
  if (!directTsc && parts[0] === 'npx') {
    const targetBin = parts.find((p, idx) => idx > 0 && !p.startsWith('-'));
    const hasLocal = targetBin && (fs.existsSync(path.join(rootWithNodeModules, 'node_modules', '.bin', targetBin)) || fs.existsSync(path.join(execDir, 'node_modules', '.bin', targetBin)) || findExecutableOnPath(targetBin));
    if (targetBin && !hasLocal) return { cmd: cmdStr, skipped: true, reason: `local-binary-not-installed:${targetBin}` };
  }
  const bin = directTsc ? directTsc.bin : parts[0];
  const args = directTsc ? directTsc.args : parts.slice(1);
  const cwd = directTsc ? directTsc.cwd : execDir;
  if (dryCheckOnly) return { cmd: cmdStr, skipped: false };
  try {
    const out = execFileSync(bin, args, { cwd, encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'] });
    return { cmd: cmdStr, ...(san.sanitized ? { effectiveReadOnlyCmd: san.effectiveCmd, sanitizedFromMutatingScript: true } : {}), ...(directTsc ? { resolvedDirectTsc: true } : {}), skipped: false, timedOut: false, timeoutMsUsed: timeoutMs, exitCode: 0, ...parseLintAndTypeCounts(out, 0) };
  } catch (err) {
    if (err?.code === 'ETIMEDOUT' || err?.signal === 'SIGTERM' || /ETIMEDOUT/i.test(String(err?.message || ''))) {
      return { cmd: cmdStr, skipped: false, timedOut: true, timeoutMsUsed: timeoutMs, exitCode: 124, errorCount: 1, warningCount: 0, reason: `gate-timed-out-after-${timeoutMs}ms` };
    }
    if (err?.code === 'ENOENT') return { cmd: cmdStr, skipped: true, reason: `binary-not-found:${bin}` };
    const combined = `${err?.stdout || ''}\n${err?.stderr || ''}`;
    if (!directTsc && /Script not found|Missing script|ERR_PNPM_NO_SCRIPT|command not found:\s*tsc|not the tsc command you are looking for|Cannot find package 'typescript'|ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL/i.test(combined)) {
      return { cmd: cmdStr, skipped: true, reason: 'script-or-tsc-not-installed' };
    }
    const code = typeof err?.status === 'number' ? err.status : 1;
    return { cmd: cmdStr, ...(san.sanitized ? { effectiveReadOnlyCmd: san.effectiveCmd, sanitizedFromMutatingScript: true } : {}), ...(directTsc ? { resolvedDirectTsc: true } : {}), skipped: false, timedOut: false, timeoutMsUsed: timeoutMs, exitCode: code, ...parseLintAndTypeCounts(combined, code) };
  }
}

export function resolveAutoBackfilledGates(absRoot, profile) {
  const cur = Array.isArray(profile?.qualityGates) ? [...profile.qualityGates] : [];
  if (cur.length > 0) return { gates: cur.slice(0, 6), autoBackfilledGates: Array.isArray(profile?.autoBackfilledGates) ? profile.autoBackfilledGates : [] };
  const probed = probeEnvironment(absRoot, profile?.ruleOverrides || null, absRoot);
  const auto = (probed.qualityGates || []).filter((g) => !runSingleGateCmd(absRoot, g, 1500, absRoot, true).skipped);
  if (auto.length > 0 && profile && typeof profile === 'object') {
    profile.qualityGates = auto;
    const cfgP = path.join(path.resolve(absRoot), '.ux', 'env-profile.json');
    if (fs.existsSync(cfgP)) { try { const raw = readJsonSafe(cfgP) || {}; raw.qualityGates = auto; fs.writeFileSync(cfgP, JSON.stringify(raw, null, 2) + '\n', 'utf8'); } catch {} }
  }
  return { gates: auto.slice(0, 6), autoBackfilledGates: auto };
}

export function captureQualityGateBaseline(absRoot, profile, options = {}) {
  const { gates } = resolveAutoBackfilledGates(absRoot, profile);
  const timeoutMs = resolveQualityGateTimeoutMs(absRoot, profile, options.timeoutMs);
  const gitState = getGitHeadState(absRoot);
  const measured = runOnCleanHeadArchiveIfDirty(absRoot, gitState, (execDir) => {
    if (gitState.isDirty && execDir === absRoot) {
      return Object.fromEntries(gates.map((g) => [g, { cmd: g, skipped: false, exitCode: 0, errorCount: 0, warningCount: 0, uncontaminatedZeroFallback: true }]));
    }
    const results = {};
    for (const g of gates) results[g] = runSingleGateCmd(execDir, g, timeoutMs, absRoot);
    return results;
  });
  return { capturedAt: new Date().toISOString(), headCommitSha: measured.headSha, captureSource: measured.captureSource, timeoutMsUsed: timeoutMs, trustedHeadBaseline: measured.trustedHead, ...(measured.dirtyFilesBypassedCount ? { dirtyFilesBypassedAtCapture: measured.dirtyFilesBypassedCount } : {}), gates: measured.data };
}

export function runQualityGatesWithRatchet(absRoot, profile, ledger, options = {}) {
  const allowSkippedGates = Boolean(options.allowSkippedGates);
  const timeoutMs = resolveQualityGateTimeoutMs(absRoot, profile, options.timeoutMs);
  const { gates, autoBackfilledGates } = resolveAutoBackfilledGates(absRoot, profile);
  const postResults = {}, skippedGates = [], timedOutGates = [];
  let anyNonZero = false, executedCount = 0;
  for (const g of gates) {
    const post = runSingleGateCmd(absRoot, g, timeoutMs, absRoot);
    postResults[g] = post;
    if (post.timedOut) { timedOutGates.push(g); executedCount += 1; }
    else if (post.skipped) skippedGates.push({ cmd: g, reason: post.reason });
    else {
      executedCount += 1;
      if (post.errorCount > 0 || post.warningCount > 0 || post.exitCode !== 0) anyNonZero = true;
    }
  }
  const curGit = getGitHeadState(absRoot);
  let baseObj = (ledger?.qualityGateBaseline?.trustedHeadBaseline && ledger.qualityGateBaseline.headCommitSha === curGit.headSha) ? ledger.qualityGateBaseline : null;
  if (anyNonZero && curGit.inGit && curGit.headSha) {
    const nonZeroGates = gates.filter((g) => !postResults[g].skipped && !postResults[g].timedOut && (postResults[g].errorCount > 0 || postResults[g].warningCount > 0 || postResults[g].exitCode !== 0));
    if (nonZeroGates.length > 0) {
      baseObj = captureQualityGateBaseline(absRoot, { ...profile, qualityGates: nonZeroGates }, { timeoutMs });
      if (ledger && typeof ledger === 'object') { ledger.qualityGateBaseline = baseObj; try { saveAuditLedger(absRoot, ledger); } catch {} }
    }
  }
  const baseline = baseObj?.gates || {};
  const evaluations = [];
  let ratchetPass = true;
  for (const g of gates) {
    const post = postResults[g];
    if (post.timedOut) {
      ratchetPass = false;
      evaluations.push({ ...post, ratchetStatus: 'TIMED_OUT', remediationHint: `Increase timeout via --gate-timeout-ms ${Math.min(300000, timeoutMs * 2)} or profile.qualityGateTimeoutMs` });
      continue;
    }
    if (post.skipped) {
      if (!allowSkippedGates) ratchetPass = false;
      evaluations.push({ ...post, ratchetStatus: allowSkippedGates ? 'SKIPPED_ALLOWED' : 'SKIPPED_FAIL_LOUD' });
      continue;
    }
    const pre = (baseline[g] && !baseline[g].skipped && !baseline[g].timedOut && baseObj?.trustedHeadBaseline) ? baseline[g] : { errorCount: 0, warningCount: 0 };
    const errDelta = post.errorCount - pre.errorCount, warnDelta = post.warningCount - pre.warningCount;
    const gateOk = post.errorCount <= pre.errorCount && errDelta <= 0 && warnDelta <= 0;
    if (!gateOk) ratchetPass = false;
    evaluations.push({
      cmd: g, ...(post.sanitizedFromMutatingScript ? { effectiveReadOnlyCmd: post.effectiveReadOnlyCmd, sanitizedFromMutatingScript: true } : {}),
      ...(post.resolvedDirectTsc ? { resolvedDirectTsc: true } : {}), ratchetStatus: gateOk ? 'PASS' : 'REGRESSION_DETECTED',
      headBaseline: { errors: pre.errorCount, warnings: pre.warningCount },
      current: { errors: post.errorCount, warnings: post.warningCount, exitCode: post.exitCode },
      netErrorDelta: errDelta, netWarningDelta: warnDelta
    });
  }
  let errorCode = null, remediationHint = null;
  if (timedOutGates.length > 0) {
    errorCode = 'QUALITY_GATE_TIMEOUT';
    remediationHint = `Gate(s) [${timedOutGates.join(', ')}] timed out at ${timeoutMs}ms; re-run with --gate-timeout-ms <ms> or set qualityGateTimeoutMs in .ux/env-profile.json.`;
  } else if (!allowSkippedGates && (gates.length === 0 || executedCount === 0 || skippedGates.length > 0)) {
    ratchetPass = false;
    errorCode = gates.length === 0 ? 'NO_QUALITY_GATES_CONFIGURED_FAIL_LOUD' : (executedCount === 0 ? 'QUALITY_GATES_ALL_SKIPPED_FAIL_LOUD' : 'QUALITY_GATE_SKIPPED_FAIL_LOUD');
    remediationHint = 'Install missing linter/typescript binaries, fix qualityGates in .ux/env-profile.json, or pass --allow-skipped-gates explicitly if intentional.';
  }
  const baselineConsistency = executedCount === 0 ? 'ALL_GATES_SKIPPED_FAIL_LOUD' : (!anyNonZero && timedOutGates.length === 0 ? 'ZERO_ISSUES_VERIFIED' : 'LIVE_CONTEMPORANEOUS_HEAD_DIFF');
  if (errorCode) process.stderr.write(`[UX-GATES FAIL-LOUD] ${errorCode}: ${remediationHint}\n`);
  return { ok: ratchetPass, ratchetPass, ...(errorCode ? { errorCode, remediationHint } : {}), ...(autoBackfilledGates.length > 0 ? { autoBackfilledGates } : {}), timeoutMsUsed: timeoutMs, configuredGateCount: gates.length, executedGateCount: executedCount, skippedGateCount: skippedGates.length, timedOutGateCount: timedOutGates.length, baselineConsistency, headCommitSha: curGit.headSha || baseObj?.headCommitSha || null, captureSource: baseObj?.captureSource || 'live-verified', hasBaseline: true, evaluations };
}
