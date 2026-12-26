import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SCRIPTS_ROOT_DIR = path.resolve(__dirname, '..');
const CATALOG_PATH = path.join(SCRIPTS_ROOT_DIR, 'rules-catalog.json');

export const CATALOG = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
export const SKILL_VERSION = CATALOG.skillVersion;
export const CURRENT_SCHEMA_VERSION = CATALOG.schemaVersion;

export function resolveCliCommand(baseDir, scriptName = 'ux-scan.js') {
  const absScript = path.join(SCRIPTS_ROOT_DIR, scriptName);
  const anchor = baseDir ? path.resolve(baseDir) : process.cwd();
  const rel = path.relative(anchor, absScript).replace(/\\/g, '/');
  const chosen = (!rel.startsWith('..') && !path.isAbsolute(rel)) ? rel : absScript.replace(/\\/g, '/');
  const quoted = /\s/.test(chosen) ? `"${chosen}"` : chosen;
  return `node ${quoted}`;
}

export const SETS = {
  uiExts: new Set(CATALOG.uiExtensions), ignoreDirs: new Set(CATALOG.ignoreDirs), readableTextTags: new Set(CATALOG.tagSets.readableTextTags),
  formControlTags: new Set(CATALOG.tagSets.formControlTags), singlelineInputTags: new Set(CATALOG.tagSets.singlelineInputTags),
  textareaTags: new Set(CATALOG.tagSets.textareaTags), buttonTags: new Set(CATALOG.tagSets.buttonTags),
  semanticBadgeTags: new Set(CATALOG.tagSets.semanticBadgeTags), layoutBoxTags: new Set(CATALOG.tagSets.layoutBoxTags),
  singleCharSeparators: new Set(CATALOG.tagSets.singleCharSeparators), ignoredEntityProps: new Set(CATALOG.entityAnatomy.ignoredEntityProps),
  ignoredMemberRoots: new Set(CATALOG.entityAnatomy.ignoredMemberRoots), layoutTriggerRules: new Set(CATALOG.layoutTriggerRules)
};

export const PATTERNS = {
  searchOrFilterInputRe: new RegExp(CATALOG.patterns.searchOrFilterInputRegex, 'i'),
  longProseInputRe: new RegExp(CATALOG.patterns.longProseInputRegex, 'i'),
  nonProseInputTypesRe: new RegExp(CATALOG.patterns.nonProseInputTypesRegex, 'i'),
  standardModalVhCapRe: new RegExp(CATALOG.patterns.standardModalVhCapRegex),
  excessModalVhRe: new RegExp(CATALOG.patterns.excessModalVhRegex),
  singleItemEditBranchRe: new RegExp(CATALOG.patterns.singleItemEditBranchRegex),
  singleItemEditFlagRe: new RegExp(CATALOG.patterns.singleItemEditFlagRegex),
  camouflageNeutralBgRe: new RegExp(CATALOG.patterns.camouflageNeutralBgRegex),
  darkVisibleBorderOrRingRe: new RegExp(CATALOG.patterns.darkVisibleBorderOrRingRegex),
  lightVisibleBorderOrRingRe: new RegExp(CATALOG.patterns.lightVisibleBorderOrRingRegex),
  expensiveLoopEffectRe: new RegExp(CATALOG.patterns.expensiveLoopEffectRegex)
};

export const HINTS = CATALOG.hints;

function matchIgnorePath(relPath, rawPat) {
  const norm = String(rawPat || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!norm || norm === '*' || norm === '**') return true;
  if (relPath === norm || relPath.endsWith(`/${norm}`) || norm.endsWith(`/${relPath}`)) return true;
  if (norm.endsWith('/') && (relPath.startsWith(norm) || `/${relPath}`.includes(`/${norm}`))) return true;
  if (norm.includes('*')) {
    const reStr = '^' + norm.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*') + '$';
    if (new RegExp(reStr).test(relPath) || new RegExp(reStr.replace(/^\^/, '(?:^|/)')).test(relPath)) return true;
  }
  return false;
}

export function isScopedIgnored(relPath, rule, profileOrList) {
  const disabled = profileOrList && !Array.isArray(profileOrList)
    ? [...(profileOrList?.ruleOverrides?.disabledRules || []), ...(Array.isArray(profileOrList?.disabledRules) ? profileOrList.disabledRules : [])]
    : [];
  if (disabled.includes(rule) || disabled.includes('*')) return true;
  const list = Array.isArray(profileOrList)
    ? profileOrList
    : [...(profileOrList?.ruleOverrides?.scopedIgnores || []), ...(Array.isArray(profileOrList?.scopedIgnores) ? profileOrList.scopedIgnores : [])];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'string') {
      if (item.includes(':')) {
        const [fp, rp] = item.split(':');
        if ((rp === '*' || rp === rule) && matchIgnorePath(relPath, fp)) return true;
      } else if (/^[A-Z0-9_]+$/.test(item) && item === rule) return true;
      else if (matchIgnorePath(relPath, item)) return true;
      continue;
    }
    const rules = [...(item.rule ? [item.rule] : []), ...(Array.isArray(item.rules) ? item.rules : [])];
    if (!(rules.length === 0 || rules.includes('*') || rules.includes(rule))) continue;
    const files = [...(item.file ? [item.file] : []), ...(item.path ? [item.path] : []), ...(item.pattern ? [item.pattern] : []), ...(item.scope ? [item.scope] : []), ...(Array.isArray(item.files) ? item.files : []), ...(Array.isArray(item.paths) ? item.paths : [])];
    if (files.length === 0 || files.some((fp) => matchIgnorePath(relPath, fp))) return true;
  }
  return false;
}

export function isSharedPrimitivePath(relPath) {
  let p = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
  // Strip monorepo package prefix (e.g. apps/ui/, packages/ui/, services/web/) so package folder "ui" never triggers Stage-0!
  p = p.replace(/^(?:apps|packages|services|clients)\/[^/]+\//, '');
  // Feature, route, page, dialog, tab, or app-wide src/ui/<domain>/ trees are NEVER atomic shared primitives!
  if (/\/(?:pages|views|routes|screens|features|modules|containers|layouts|dialogs|modals|tabs|panels|workspaces)\//i.test(`/${p}`)) {
    return false;
  }
  if (/^(?:src\/)?components\/(?:ui|common|shared|primitives)\/[^/]+$/i.test(p)) return true;
  if (/^(?:src\/)?ui\/components\/(?:ui|common|shared|primitives)\/[^/]+$/i.test(p)) return true;
  if (/^(?:src\/)?(?:design-system|primitives)\/[^/]+$/i.test(p)) return true;
  if (/^(?:src\/)?(?:common|shared)\/(?:components\/)?[^/]+$/i.test(p)) return true;
  return false;
}

export const RESOLVED_DISPOSITIONS = new Set([
  'PASS', 'PASS_WITH_EXCEPTION', 'ARCH_EXCEPTION', 'FALSE_POSITIVE', 'DEFERRED'
]);

export const STATUS_PRECEDENCE = {
  JUDGE_FAIL: 6,
  OPEN_ISSUES: 5,
  DEFERRED: 4,
  ARCH_EXCEPTION: 3,
  FALSE_POSITIVE: 2,
  PASS: 1
};

export function isResolvedStatus(st) {
  return RESOLVED_DISPOSITIONS.has(st);
}

export function isExceptionLikeStatus(st) {
  return st === 'PASS_WITH_EXCEPTION' || st === 'ARCH_EXCEPTION' || st === 'FALSE_POSITIVE' || st === 'DEFERRED';
}

export function resolveUnifiedReason(obj) {
  if (!obj || typeof obj !== 'object') return '';
  for (const k of ['reason', 'dispositionReason', 'summary', 'notes', 'rationale']) {
    const v = String(obj[k] ?? '').trim();
    if (v) return v;
  }
  return '';
}

export function normalizeVerdictStatus(rawStatus) {
  const s = String(rawStatus || 'CLEAN').trim().toUpperCase();
  if (s === 'JUDGE_FAIL' || s === 'REJECTED' || s === 'FAIL') return 'JUDGE_FAIL';
  if (s === 'CONFIRMED_DEFECT' || s === 'DEFECT' || s === 'OPEN_ISSUES' || s === 'OPEN') return 'OPEN_ISSUES';
  if (s === 'DEFERRED' || s === 'DEFERRED_DEBT' || s === 'DEFERRED_OUT_OF_SCOPE' || s === 'WONT_FIX_NOW' || s === 'KNOWN_DEBT') return 'DEFERRED';
  if (s === 'ARCH_EXCEPTION' || s === 'PASS_WITH_EXCEPTION' || s === 'INTENTIONAL_DESIGN') return 'ARCH_EXCEPTION';
  if (s === 'FALSE_POSITIVE' || s === 'NOT_A_DEFECT') return 'FALSE_POSITIVE';
  if (s === 'JUDGE_PASS') return 'JUDGE_PASS';
  if (s === 'CLEAN' || s === 'FIXED' || s === 'CLEAN_OR_FIXED' || s === 'PASS') return 'PASS';
  return 'PASS';
}

export function formatCanonicalLedgerNote({ status, actor = 'lead-batch', gates = 'R1-R6', rulesFixed = [], rawNote = '' }) {
  const cleanSummary = String(rawNote || '')
    .replace(/^\[[A-Z_]+\|[^\]]+\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || (isResolvedStatus(status) ? 'Verified clean against 6-gate rubric' : 'Open UX defect recorded');
  const fixedTag = Array.isArray(rulesFixed) && rulesFixed.length > 0 ? `|fixed=${rulesFixed.join('+')}` : '';
  return `[${status}|${gates}|actor=${actor}${fixedTag}] ${cleanSummary}`;
}

export function extractInheritedRuleDispositions(entry) {
  const map = { ...(entry?.ruleDispositions && typeof entry.ruleDispositions === 'object' ? entry.ruleDispositions : {}) };
  if (Object.keys(map).length === 0 && entry && isExceptionLikeStatus(entry.status)) {
    const rsn = String(entry.dispositionReason || entry.exceptionReason || '').trim();
    if (rsn.length >= 10) {
      for (const r of (Array.isArray(entry.disposedRules) ? entry.disposedRules : ['*'])) {
        map[r] = { status: entry.status, dispositionType: entry.dispositionType || 'architectural-exception', reason: rsn };
      }
    }
  }
  return map;
}

export function applyRuleDispositionSuppressions(scannedFiles, ledger, forceRescan = false, includeDeferred = false) {
  const entries = ledger?.entries || {};
  let suppressedHotspotCount = 0;
  const fpRuleFileCounts = {};
  for (const [, ent] of Object.entries(entries)) {
    const rd = extractInheritedRuleDispositions(ent);
    for (const [r, info] of Object.entries(rd)) {
      if (r !== '*' && info?.status === 'FALSE_POSITIVE') fpRuleFileCounts[r] = (fpRuleFileCounts[r] || 0) + 1;
    }
  }
  if (!forceRescan) {
    for (const sf of scannedFiles) {
      const rd = extractInheritedRuleDispositions(entries[sf.file]);
      if (Object.keys(rd).length === 0 || sf.hotspots.length === 0) continue;
      const before = sf.hotspots.length;
      sf.hotspots = sf.hotspots.filter((h) => {
        const hitDisp = (h.anchor && rd[h.anchor]) || rd[h.rule] || rd['*'];
        const allowedSt = hitDisp && (hitDisp.status === 'FALSE_POSITIVE' || hitDisp.status === 'ARCH_EXCEPTION' || (includeDeferred && hitDisp.status === 'DEFERRED'));
        return !(allowedSt && String(hitDisp.reason || '').length >= 10);
      });
      suppressedHotspotCount += (before - sf.hotspots.length);
    }
  }
  const lowPrecisionRules = Object.entries(fpRuleFileCounts).filter(([, cnt]) => cnt >= 3).map(([rule, fpFiles]) => ({ rule, fpFiles }));
  return { suppressedHotspotCount, lowPrecisionRules };
}

export function normalizeHotspotDispositions(rawList, nowIso) {
  const outMap = {}, outItems = [], confirmedHotspots = [];
  if (!Array.isArray(rawList)) return { outMap, outItems, confirmedHotspots };
  for (const hd of rawList) {
    if (!hd || typeof hd !== 'object' || !hd.rule) continue;
    const rawD = String(hd.disposition ?? hd.status ?? 'FALSE_POSITIVE').trim().toUpperCase();
    if (rawD === 'FIXED' || rawD === 'CLEAN' || rawD === 'PASS') continue;
    const normSt = normalizeVerdictStatus(rawD);
    const rsn = resolveUnifiedReason(hd);
    if (normSt === 'OPEN_ISSUES') {
      confirmedHotspots.push({ rule: String(hd.rule).trim(), ...(hd.anchor ? { anchor: String(hd.anchor) } : {}), ...(hd.pattern ? { pattern: String(hd.pattern).slice(0, 96) } : {}), ...(hd.lines ? { lines: String(hd.lines) } : {}), summary: rsn || 'Confirmed UX defect' });
      continue;
    }
    if (!['FALSE_POSITIVE', 'ARCH_EXCEPTION', 'DEFERRED'].includes(normSt) || rsn.length < 10) continue;
    const dispType = normSt === 'FALSE_POSITIVE' ? 'false-positive' : (normSt === 'DEFERRED' ? 'deferred-debt' : 'architectural-exception');
    const rec = { rule: String(hd.rule).trim(), ...(hd.anchor ? { anchor: String(hd.anchor) } : {}), ...(hd.lines ? { lines: String(hd.lines) } : {}), status: normSt, dispositionType: dispType, reason: rsn, updatedAt: nowIso };
    outMap[rec.rule] = rec;
    if (rec.anchor) outMap[rec.anchor] = rec;
    outItems.push(rec);
  }
  return { outMap, outItems, confirmedHotspots };
}

export function countStandaloneSnippetOccurrences(content, snippet) {
  const clean = String(snippet || '').trim();
  if (!clean) return 0;
  const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const boundaryRe = /^[A-Za-z0-9_-]+$/.test(clean)
    ? new RegExp(`(?<![A-Za-z0-9_:-])${esc}(?![A-Za-z0-9_-])`, 'g')
    : new RegExp(esc, 'g');
  return (String(content || '').match(boundaryRe) || []).length;
}

export function verifyPrescribedFixApplied(absFile, curHash, prescribedFix, remainingHotspotsOrCount, hasBrowserEvidence) {
  if (!prescribedFix || typeof prescribedFix !== 'object') return { eligible: false, reason: 'no-prescribed-fix' };
  if (prescribedFix.prescribedFromHash && prescribedFix.prescribedFromHash === curHash) return { eligible: false, reason: 'file-unchanged-since-judge-prescription' };
  if (prescribedFix.requiresBrowserEvidence && !hasBrowserEvidence) return { eligible: false, reason: 'prescribed-fix-requires-browser-evidence' };
  const replacement = String(prescribedFix.replacementSnippet ?? prescribedFix.expectedSnippet ?? '').trim();
  if (replacement.length < 3) return { eligible: false, reason: 'no-concrete-replacement-snippet' };
  let content = '';
  try { content = fs.readFileSync(absFile, 'utf8'); } catch { return { eligible: false, reason: 'file-read-failed' }; }
  const normQ = (s) => s.replace(/['"`]/g, '"').replace(/\s+/g, ' ').trim();
  const directIdx = content.indexOf(replacement);
  if (directIdx === -1 && !normQ(content).includes(normQ(replacement))) return { eligible: false, reason: 'replacement-snippet-not-found-in-file' };
  const target = String(prescribedFix.targetSnippet ?? '').trim();
  if (target && target !== replacement && !replacement.includes(target)) {
    const afterCnt = countStandaloneSnippetOccurrences(content, target);
    const beforeCnt = Number(prescribedFix.targetOccurrenceCountBefore);
    if (Number.isFinite(beforeCnt) && beforeCnt > 0 ? afterCnt >= beforeCnt : afterCnt > 0) {
      return { eligible: false, reason: 'old-target-snippet-still-present' };
    }
  }
  if (Array.isArray(remainingHotspotsOrCount) && remainingHotspotsOrCount.length > 0) {
    const startLine = directIdx !== -1 ? content.slice(0, directIdx).split(/\r?\n/).length : -1;
    const endLine = startLine !== -1 ? startLine + replacement.split(/\r?\n/).length : -1;
    const overlapsTouched = remainingHotspotsOrCount.some((h) => {
      if (prescribedFix.rule && h.rule === prescribedFix.rule) return true;
      if (startLine === -1) return false;
      const [hs, he = hs] = String(h.lines || '0').split('-').map(Number);
      return hs <= endLine + 1 && he >= startLine - 1;
    });
    if (overlapsTouched) return { eligible: false, reason: 'hotspot-remains-on-prescribed-target-lines' };
  } else if (typeof remainingHotspotsOrCount === 'number' && remainingHotspotsOrCount > 0) {
    return { eligible: false, reason: 'remaining-static-hotspots' };
  }
  return { eligible: true, rationale: prescribedFix.rationale || 'Verified Judge prescribedFix verbatim on target lines' };
}
