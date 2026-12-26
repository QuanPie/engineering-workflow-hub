import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { resolveUnifiedReason } from './catalog.js';
import { ALLOWED_SHARED_FILE_RE, detectSharedWriteResources, inspectSharedWriteDescriptors, applySharedWriteProposals } from './shared-write-mergers.js';

export { detectSharedWriteResources, inspectSharedWriteDescriptors, applySharedWriteProposals };

export const SUBAGENT_VERDICT_SCHEMA_EXAMPLE = 'Write JSON to .ux/shard-verdicts-<shardId>.json & run --validate-verdicts: { "verdicts": [{ "file": "<repoRelPath>", "outcome": "CLEAN|DEFERRED_OUT_OF_SCOPE|CONFIRMED_DEFECT", "modified": false, "summary": "<note>", "rulesFixed": [], "hotspots": [{ "rule": "<RULE_ID>", "anchor": "<optionalAnchor>", "disposition": "NOT_A_DEFECT|DEFERRED_OUT_OF_SCOPE|CONFIRMED_DEFECT", "reason": "<>=10 chars>" }] }], "sharedWriteProposals": [{ "targetFile": "src/locales/en.ts", "entries": { "ns.key": "Val" } }] }';

export const JUDGE_VERDICT_SCHEMA_EXAMPLE = 'Final Judge JSON (.ux/verdicts-judge.json): { "judgePassFiles": ["src/Page.tsx"], "judgeNotes": "<>=6 chars>", "prescribedFixes": [{ "file": "src/Other.tsx", "rule": "<RULE_ID>", "targetSnippet": "<old>", "replacementSnippet": "<new>", "rationale": "<>=6 chars>" }] }';

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  'shardId', 'actor', 'mode', 'aborted', 'verdicts', 'results', 'sharedWriteProposals',
  'judgePassFiles', 'judgeNotes', 'notes', 'summary', 'files', 'prescribedFixes', 'browserEvidence'
]);

const VALID_VERDICT_OUTCOMES = new Set([
  'CLEAN', 'FIXED', 'CLEAN_OR_FIXED', 'PASS', 'OPEN_ISSUES', 'OPEN', 'CONFIRMED_DEFECT', 'DEFECT',
  'FALSE_POSITIVE', 'ARCH_EXCEPTION', 'PASS_WITH_EXCEPTION', 'NOT_A_DEFECT', 'INTENTIONAL_DESIGN',
  'DEFERRED', 'DEFERRED_DEBT', 'DEFERRED_OUT_OF_SCOPE', 'WONT_FIX_NOW', 'KNOWN_DEBT',
  'JUDGE_PASS', 'JUDGE_FAIL', 'REJECTED', 'FAIL'
]);

const VALID_HOTSPOT_DISPOSITIONS = new Set([
  'NOT_A_DEFECT', 'INTENTIONAL_DESIGN', 'FALSE_POSITIVE', 'ARCH_EXCEPTION', 'PASS_WITH_EXCEPTION',
  'DEFERRED', 'DEFERRED_DEBT', 'DEFERRED_OUT_OF_SCOPE', 'WONT_FIX_NOW', 'KNOWN_DEBT',
  'CONFIRMED_DEFECT', 'DEFECT', 'OPEN_ISSUES', 'FIXED', 'CLEAN', 'PASS'
]);

const EXACT_PLACEHOLDER_TOKEN_RE = /^(?:\.{2,}|\?{2,}|-+|tbd|todo|fixme|n\/?a|none|null|undefined|placeholder|same\s+as\s+above)$/i;
const TEMPLATE_BRACKET_TOKEN_RE = /^<\s*(?:reason|summary|notes?|file|path|status|outcome|disposition|insert\b[^>]*)>\s*$|<\s*(?:reason|insert)\b[^>/]*>|\[\s*(?:TBD|TODO|FIXME|INSERT|PLACEHOLDER)\b[^\]]*\]/i;
const PLACEHOLDER_PATH_RE = /(?:^|\/)path\/to\/|<[^>]+>|\.\.\.|\*|^(?:[ab]|foo|bar|example|sample|placeholder)\.[jt]sx?$/i;

export function isPlaceholderGarbageText(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return false;
  return EXACT_PLACEHOLDER_TOKEN_RE.test(str) || TEMPLATE_BRACKET_TOKEN_RE.test(str) || /^(.)\1{7,}$/.test(str);
}

export function extractVerdictArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.verdicts)) return payload.verdicts;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}

export function extractHotspotArray(item) {
  if (Array.isArray(item?.hotspots)) return item.hotspots;
  if (Array.isArray(item?.hotspotDispositions)) return item.hotspotDispositions;
  if (Array.isArray(item?.dispositions)) return item.dispositions;
  return [];
}

export function normalizeVerdictPayloadAliases(payload) {
  const normalizedAliases = [];
  if (!payload || typeof payload !== 'object') return { payload, normalizedAliases };
  const normProposal = (p, lbl) => {
    if (!p || typeof p !== 'object') return;
    if (!p.targetFile && typeof (p.file || p.filePath || p.path) === 'string') {
      p.targetFile = String(p.file || p.filePath || p.path).trim();
      normalizedAliases.push(`${lbl}: normalized file/path -> targetFile ("${p.targetFile}")`);
    }
  };
  if (Array.isArray(payload.sharedWriteProposals)) payload.sharedWriteProposals.forEach((p, i) => normProposal(p, `sharedWriteProposals[${i}]`));
  if (Array.isArray(payload.prescribedFixes)) {
    payload.prescribedFixes.forEach((pf, i) => {
      if (pf && typeof pf === 'object' && !pf.file && typeof (pf.targetFile || pf.filePath || pf.path) === 'string') {
        pf.file = String(pf.targetFile || pf.filePath || pf.path).trim();
        normalizedAliases.push(`prescribedFixes[${i}]: normalized targetFile/path -> file ("${pf.file}")`);
      }
    });
  }
  extractVerdictArray(payload).forEach((it, idx) => {
    if (!it || typeof it !== 'object') return;
    if (!it.file && typeof (it.targetFile || it.filePath || it.path) === 'string') {
      it.file = String(it.targetFile || it.filePath || it.path).trim();
      normalizedAliases.push(`verdicts[${idx}]: normalized targetFile/path -> file ("${it.file}")`);
    }
    if (Array.isArray(it.sharedWriteProposals)) it.sharedWriteProposals.forEach((p, j) => normProposal(p, `verdicts[${idx}].sharedWriteProposals[${j}]`));
    extractHotspotArray(it).forEach((hd, hIdx) => {
      if (hd && typeof hd === 'object' && !hd.rule && typeof (hd.ruleId || hd.id) === 'string') {
        hd.rule = String(hd.ruleId || hd.id).trim();
        normalizedAliases.push(`verdicts[${idx}].hotspots[${hIdx}]: normalized ruleId -> rule ("${hd.rule}")`);
      }
    });
  });
  return { payload, normalizedAliases };
}

export function validateVerdictPayloadSchema(payload, repoRoot) {
  const absRoot = path.resolve(repoRoot);
  const schemaErrors = [];
  const reAuditActors = new Set();
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errorCode: 'VERDICT_SCHEMA_INVALID_REAUDIT_REQUIRED', reAuditRequired: true, reAuditActors: ['subagent'], expectedSchema: SUBAGENT_VERDICT_SCHEMA_EXAMPLE, schemaErrors: ['Payload must be a JSON object { "verdicts": [...] } or array.'] };
  }
  const { normalizedAliases } = normalizeVerdictPayloadAliases(payload);
  if (!Array.isArray(payload)) {
    const unknownTop = Object.keys(payload).filter((k) => !ALLOWED_TOP_LEVEL_KEYS.has(k));
    if (unknownTop.length > 0) {
      schemaErrors.push(`Unsupported top-level key(s): [${unknownTop.join(', ')}]. Allowed keys: verdicts, sharedWriteProposals, judgePassFiles, judgeNotes, prescribedFixes, browserEvidence.`);
      reAuditActors.add(payload.actor === 'final-judge' ? 'final-judge' : 'subagent');
    }
  }

  const checkFile = (rawFile, actorLabel, idxLabel) => {
    if (typeof rawFile !== 'string' || !rawFile.trim()) {
      schemaErrors.push(`${idxLabel}: expected repo-relative file path string (got ${typeof rawFile})`);
      reAuditActors.add(actorLabel);
      return null;
    }
    const clean = rawFile.trim();
    const absF = fs.existsSync(path.resolve(process.cwd(), clean)) ? path.resolve(process.cwd(), clean) : path.resolve(absRoot, clean);
    const exists = fs.existsSync(absF) && fs.statSync(absF).isFile();
    if (!exists && PLACEHOLDER_PATH_RE.test(clean)) { schemaErrors.push(`${idxLabel}: placeholder file path "${clean}" rejected`); reAuditActors.add(actorLabel); return null; }
    if (!exists) { schemaErrors.push(`${idxLabel}: file "${clean}" does not exist on disk under ${absRoot}`); reAuditActors.add(actorLabel); return null; }
    return absF;
  };
  const checkText = (val, fieldName, actorLabel, idxLabel, minLen = 0) => {
    const str = String(val ?? '').trim();
    if (str && isPlaceholderGarbageText(str)) { schemaErrors.push(`${idxLabel}: "${fieldName}" contains placeholder "${str.slice(0, 45)}"`); reAuditActors.add(actorLabel); return false; }
    if (minLen > 0 && str.length < minLen) { schemaErrors.push(`${idxLabel}: "${fieldName}" needs >= ${minLen} chars; got "${str}" (${str.length} chars)`); reAuditActors.add(actorLabel); return false; }
    return true;
  };
  const checkProposals = (arr, actorLabel, prefixLbl) => {
    arr.forEach((p, idx) => {
      const lbl = `${prefixLbl}[${idx}]`;
      if (!p || typeof p !== 'object' || typeof p.targetFile !== 'string' || !p.targetFile.trim()) { schemaErrors.push(`${lbl}: requires { "targetFile": "src/locales/...", "entries": { "key": "val" } }`); reAuditActors.add(actorLabel); return; }
      const rel = path.relative(absRoot, path.resolve(absRoot, p.targetFile.trim())).replace(/\\/g, '/');
      if (rel.startsWith('..') || !ALLOWED_SHARED_FILE_RE.test(rel)) { schemaErrors.push(`${lbl}: targetFile "${p.targetFile}" is not an allowed shared locale/token resource`); reAuditActors.add(actorLabel); }
      const hasCssLines = rel.endsWith('.css') && (Array.isArray(p.lines) || typeof p.appendText === 'string');
      if (!hasCssLines && (!p.entries || typeof p.entries !== 'object' || Array.isArray(p.entries) || Object.keys(p.entries).length === 0)) {
        schemaErrors.push(`${lbl}: "entries" must be a non-empty key-value object { "ns.key": "value" }`);
        reAuditActors.add(actorLabel);
      }
    });
  };

  const topJudge = Array.isArray(payload?.judgePassFiles) ? payload.judgePassFiles : (payload?.actor === 'final-judge' && Array.isArray(payload?.files) ? payload.files : null);
  const hasPrescribed = Array.isArray(payload?.prescribedFixes) && payload.prescribedFixes.length > 0;
  if (topJudge) {
    if (topJudge.length === 0 && !hasPrescribed) { schemaErrors.push('judgePassFiles cannot be empty unless prescribedFixes is non-empty'); reAuditActors.add('final-judge'); }
    checkText(payload.judgeNotes ?? payload.notes ?? payload.summary ?? '', 'judgeNotes', 'final-judge', 'finalJudge', 6);
    topJudge.forEach((jf, idx) => checkFile(jf, 'final-judge', `judgePassFiles[${idx}]`));
  }
  if (Array.isArray(payload?.prescribedFixes)) {
    payload.prescribedFixes.forEach((pf, idx) => {
      const lbl = `prescribedFixes[${idx}]`;
      checkFile(pf?.file, 'final-judge', lbl);
      checkText(pf?.replacementSnippet ?? pf?.expectedSnippet ?? '', 'replacementSnippet', 'final-judge', lbl, 3);
      checkText(resolveUnifiedReason(pf), 'rationale', 'final-judge', lbl, 6);
    });
  }
  if (Array.isArray(payload?.sharedWriteProposals)) checkProposals(payload.sharedWriteProposals, 'shard-subagent', 'sharedWriteProposals');
  if (payload?.browserEvidence && typeof payload.browserEvidence === 'object') checkText(payload.browserEvidence.actor || '', 'browserEvidence.actor', 'browser-harness', 'browserEvidence', 2);

  const results = extractVerdictArray(payload);
  if (!Array.isArray(payload) && !payload.aborted && results.length === 0 && !topJudge && !hasPrescribed && !(Array.isArray(payload?.sharedWriteProposals) && payload.sharedWriteProposals.length > 0) && !payload?.browserEvidence) {
    schemaErrors.push('Empty or unrecognized verdict payload: provide non-empty "verdicts", "judgePassFiles", "prescribedFixes", or "sharedWriteProposals".');
    reAuditActors.add('subagent');
  }

  results.forEach((it, idx) => {
    const label = `verdicts[${idx}]`;
    if (!it || typeof it !== 'object') { schemaErrors.push(`${label}: entry must be an object`); reAuditActors.add('shard-subagent'); return; }
    const rawSt = String(it.outcome ?? it.status ?? 'CLEAN').trim().toUpperCase();
    const actor = (it.actor === 'final-judge' || rawSt.startsWith('JUDGE_') || payload?.actor === 'final-judge') ? 'final-judge' : (it.shardId || 'shard-subagent');
    if (!VALID_VERDICT_OUTCOMES.has(rawSt)) { schemaErrors.push(`${label}: invalid outcome/status "${it.outcome ?? it.status}"`); reAuditActors.add(actor); }
    checkFile(it.file, actor, label);
    const unifiedNote = resolveUnifiedReason(it);
    checkText(unifiedNote, 'summary', actor, label, rawSt === 'JUDGE_PASS' ? 6 : 0);
    if (['FALSE_POSITIVE', 'ARCH_EXCEPTION', 'PASS_WITH_EXCEPTION', 'DEFERRED', 'DEFERRED_DEBT'].includes(rawSt)) checkText(unifiedNote, 'reason/summary', actor, label, 10);
    if (it.hotspots !== undefined && !Array.isArray(it.hotspots)) {
      schemaErrors.push(`${label}.hotspots: must be an array of objects [{ "rule": "...", "disposition": "...", "reason": "..." }]`);
      reAuditActors.add(actor);
    }
    if (Array.isArray(it.sharedWriteProposals)) checkProposals(it.sharedWriteProposals, actor, `${label}.sharedWriteProposals`);
    extractHotspotArray(it).forEach((hd, hIdx) => {
      const hLbl = `${label}.hotspots[${hIdx}]`;
      if (!hd || typeof hd !== 'object' || Array.isArray(hd) || typeof hd.rule !== 'string' || !hd.rule.trim()) { schemaErrors.push(`${hLbl}: malformed hotspot (expected object { "rule": "RULE_ID", "disposition": "NOT_A_DEFECT|DEFERRED_OUT_OF_SCOPE|CONFIRMED_DEFECT", "reason": ">=10 chars" })`); reAuditActors.add(actor); return; }
      const hSt = String(hd.disposition ?? hd.status ?? 'FALSE_POSITIVE').trim().toUpperCase();
      if (!VALID_HOTSPOT_DISPOSITIONS.has(hSt)) { schemaErrors.push(`${hLbl}: invalid hotspot disposition "${hd.disposition ?? hd.status}"`); reAuditActors.add(actor); }
      if (!['FIXED', 'CLEAN', 'PASS'].includes(hSt)) checkText(resolveUnifiedReason(hd) || unifiedNote, 'reason', actor, hLbl, hSt === 'CONFIRMED_DEFECT' || hSt === 'DEFECT' ? 6 : 10);
    });
    if (it.prescribedFix && typeof it.prescribedFix === 'object') checkText(it.prescribedFix.replacementSnippet ?? it.prescribedFix.expectedSnippet ?? '', 'prescribedFix.replacementSnippet', actor, label, 3);
  });

  if (schemaErrors.length > 0) {
    const isJudgeErr = reAuditActors.has('final-judge');
    const expected = isJudgeErr ? JUDGE_VERDICT_SCHEMA_EXAMPLE : SUBAGENT_VERDICT_SCHEMA_EXAMPLE;
    return {
      valid: false, errorCode: 'VERDICT_SCHEMA_INVALID_REAUDIT_REQUIRED', reAuditRequired: true,
      reAuditActors: [...reAuditActors], expectedSchema: expected,
      reAuditPromptHint: `Rejected ${schemaErrors.length} invalid field(s) from [${[...reAuditActors].join(', ')}]. Match expectedSchema: ${expected}`,
      schemaErrors
    };
  }
  return { valid: true, schemaErrors: [], ...(normalizedAliases.length > 0 ? { normalizedAliases } : {}) };
}

export function runWriteOrValidateVerdictFile(repoRoot, targetOrJson, explicitJsonToWrite = null) {
  const isWriteMode = explicitJsonToWrite !== null;
  const outPath = isWriteMode ? path.resolve(process.cwd(), targetOrJson) : null;
  let parsed = null, existingFilePath = null;
  try {
    const cand = !isWriteMode ? path.resolve(process.cwd(), targetOrJson) : null;
    if (isWriteMode) parsed = JSON.parse(explicitJsonToWrite === '-' ? fs.readFileSync(0, 'utf8') : explicitJsonToWrite);
    else if (cand && fs.existsSync(cand) && fs.statSync(cand).isFile()) { existingFilePath = cand; parsed = JSON.parse(fs.readFileSync(cand, 'utf8')); }
    else parsed = JSON.parse(targetOrJson);
  } catch (e) {
    return { valid: false, ok: false, errorCode: 'VERDICT_JSON_PARSE_ERROR', schemaErrors: [`Invalid JSON syntax: ${e.message}`], expectedSchema: SUBAGENT_VERDICT_SCHEMA_EXAMPLE };
  }
  const vRes = validateVerdictPayloadSchema(parsed, repoRoot);
  if (!vRes.valid) return { ok: false, ...vRes };
  const saveTarget = outPath || (existingFilePath && vRes.normalizedAliases?.length ? existingFilePath : null);
  if (saveTarget) {
    fs.mkdirSync(path.dirname(saveTarget), { recursive: true });
    fs.writeFileSync(saveTarget, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
  }
  return { ok: true, ...vRes, ...(outPath ? { writtenVerdictFile: path.relative(path.resolve(repoRoot), outPath).replace(/\\/g, '/') } : {}) };
}

export function getGitHeadState(absRoot) {
  try {
    const opts = { cwd: absRoot, encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] };
    const headSha = execFileSync('git', ['rev-parse', 'HEAD'], opts).trim();
    const status = execFileSync('git', ['status', '--porcelain'], opts).trim();
    const dirtyFiles = status ? status.split(/\r?\n/).map((l) => l.slice(3).trim().split(' -> ').pop()).filter(Boolean) : [];
    return { inGit: true, headSha, isDirty: dirtyFiles.length > 0, dirtyFiles };
  } catch {
    return { inGit: false, headSha: null, isDirty: false, dirtyFiles: [] };
  }
}

export function runOnCleanHeadArchiveIfDirty(absRoot, gitState, runnerFn) {
  if (!gitState.inGit || !gitState.headSha) return { captureSource: 'no-git-working-tree', headSha: null, trustedHead: false, data: runnerFn(absRoot) };
  if (!gitState.isDirty) return { captureSource: 'clean-head', headSha: gitState.headSha, trustedHead: true, data: runnerFn(absRoot) };
  const wtDir = path.join(absRoot, '.ux', `head-baseline-${process.pid}`);
  try {
    fs.mkdirSync(path.dirname(wtDir), { recursive: true });
    execFileSync('git', ['worktree', 'add', '-q', '--detach', wtDir, 'HEAD'], { cwd: absRoot, timeout: 5000, stdio: 'ignore' });
    return { captureSource: 'ephemeral-clean-head-worktree', headSha: gitState.headSha, dirtyFilesBypassedCount: gitState.dirtyFiles.length, trustedHead: true, data: runnerFn(wtDir) };
  } catch {
    return { captureSource: 'dirty-working-tree-fallback', headSha: gitState.headSha, trustedHead: false, data: runnerFn(absRoot) };
  } finally {
    try { execFileSync('git', ['worktree', 'remove', '--force', wtDir], { cwd: absRoot, timeout: 4000, stdio: 'ignore' }); } catch {}
    try { if (fs.existsSync(wtDir)) fs.rmSync(wtDir, { recursive: true, force: true }); } catch {}
  }
}
