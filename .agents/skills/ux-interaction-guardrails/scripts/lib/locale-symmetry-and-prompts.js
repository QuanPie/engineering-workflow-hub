/**
 * UX Interaction Guardrails v10.2: HEAD-differential Unicode/CJK AST locale symmetry ratchet,
 * shard verdict loader, Fixer prompt builder & O(1) constant-token Final Judge prompt builder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveCliCommand, extractInheritedRuleDispositions } from './catalog.js';
import { normalizeCodePatternForAnchor } from './semantic-anchors-and-idioms.js';
import { extractLocaleKeysFromFile, inspectLocaleFileAst } from './ts-object-ast.js';
import { readGitHeadLocaleKeys } from './session-diff-and-directives.js';

export { extractLocaleKeysFromFile };

export function checkLocaleKeySymmetry(repoRoot, sharedFiles = [], options = {}) {
  const absRoot = path.resolve(repoRoot);
  const strictPreexisting = Boolean(options.strictPreexistingLocales);
  const baselineMissingMap = options.ledger?.localeSymmetryBaseline || null;
  const byDir = new Map();
  for (const rel of sharedFiles) {
    if (!/(?:^|\/)?(?:locales?|i18n|messages|translations)\//i.test(rel) || !/\.(?:json|[jt]s)$/i.test(rel)) continue;
    const base = path.posix.basename(rel);
    if (/^(?:index|types|config|schema|i18n|utils)\./i.test(base)) continue;
    const groupKey = `${path.posix.dirname(rel)}::${rel.endsWith('.json') ? 'json' : 'ts'}`;
    if (!byDir.has(groupKey)) byDir.set(groupKey, []);
    byDir.get(groupKey).push(rel);
  }

  const asymmetricFiles = [], preExistingAsymmetricFiles = [], duplicateKeyFiles = [];
  let newlyIntroducedTotal = 0, preExistingTotal = 0;

  for (const [, files] of byDir.entries()) {
    const keyMap = new Map(), headKeyMap = new Map();
    const unionKeys = new Set(), headUnionKeys = new Set();
    let allInHead = true;
    for (const rel of files) {
      const inspected = inspectLocaleFileAst(path.join(absRoot, rel));
      if (inspected.duplicateKeys.length > 0) {
        duplicateKeyFiles.push({ localeFile: rel, duplicateKeys: inspected.duplicateKeys.map((d) => d.fullPath) });
      }
      keyMap.set(rel, inspected.keys);
      for (const k of inspected.keys) unionKeys.add(k);
      const headInfo = readGitHeadLocaleKeys(absRoot, rel);
      if (headInfo.inHead && headInfo.keys) {
        headKeyMap.set(rel, headInfo.keys);
        for (const hk of headInfo.keys) headUnionKeys.add(hk);
      } else allInHead = false;
    }
    if (files.length < 2 || unionKeys.size === 0) continue;

    for (const rel of files) {
      const own = keyMap.get(rel);
      const missing = [...unionKeys].filter((k) => !own.has(k)).sort();
      if (missing.length === 0) continue;

      const preMissingSet = new Set(Array.isArray(baselineMissingMap?.[rel]) ? baselineMissingMap[rel] : []);
      if (allInHead && headKeyMap.has(rel)) {
        const headOwn = headKeyMap.get(rel);
        for (const hk of headUnionKeys) { if (!headOwn.has(hk)) preMissingSet.add(hk); }
      }
      const newlyIntroduced = strictPreexisting ? missing : missing.filter((k) => !preMissingSet.has(k));
      const preExisting = missing.filter((k) => preMissingSet.has(k));
      newlyIntroducedTotal += newlyIntroduced.length;
      preExistingTotal += preExisting.length;

      const rec = {
        localeFile: rel,
        missingKeyCount: missing.length,
        missingKeys: missing.slice(0, 25),
        newlyIntroducedMissingCount: newlyIntroduced.length,
        newlyIntroducedMissingKeys: newlyIntroduced.slice(0, 25),
        ...(preExisting.length > 0 ? { preExistingHeadMissingCount: preExisting.length, preExistingHeadMissingKeys: preExisting.slice(0, 15) } : {})
      };
      if (newlyIntroduced.length > 0) asymmetricFiles.push(rec);
      else preExistingAsymmetricFiles.push(rec);
    }
  }

  return {
    symmetric: newlyIntroducedTotal === 0 && duplicateKeyFiles.length === 0,
    asymmetricFiles,
    ...(preExistingTotal > 0 ? { preExistingDebtRatcheted: newlyIntroducedTotal === 0, preExistingMissingKeyCount: preExistingTotal, preExistingAsymmetricFiles } : {}),
    ...(duplicateKeyFiles.length > 0 ? { duplicateKeyFiles } : {})
  };
}

export function expandVerdictFileInputs(repoRoot, rawArg, fileRegex = /^shard-verdicts-.*\.json$/i) {
  const absRoot = path.resolve(repoRoot);
  if (Array.isArray(rawArg)) {
    return rawArg.flatMap((item) => expandVerdictFileInputs(absRoot, item, fileRegex));
  }
  const str = String(rawArg || '').trim();
  if (str.startsWith('{') || str.startsWith('[')) return [{ label: 'inline-json', payload: JSON.parse(str) }];

  const parts = str.split(',').map((s) => s.trim()).filter(Boolean);
  const resolvedFiles = [];
  for (const p of parts) {
    if (p === 'auto' || p.includes('*')) {
      const uxDir = path.join(absRoot, '.ux');
      const re = p.includes('*')
        ? new RegExp('^' + path.basename(p).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i')
        : fileRegex;
      if (fs.existsSync(uxDir)) {
        const matched = fs.readdirSync(uxDir).filter((fn) => re.test(fn)).sort().map((fn) => path.join(uxDir, fn));
        resolvedFiles.push(...matched);
      }
      continue;
    }
    const cand = fs.existsSync(path.resolve(process.cwd(), p)) ? path.resolve(process.cwd(), p) : path.resolve(absRoot, p);
    if (fs.existsSync(cand) && fs.statSync(cand).isDirectory()) {
      resolvedFiles.push(...fs.readdirSync(cand).filter((fn) => fileRegex.test(fn)).sort().map((fn) => path.join(cand, fn)));
    } else if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      resolvedFiles.push(cand);
    } else {
      throw new Error(`Input file not found on disk: ${p}`);
    }
  }
  return [...new Set(resolvedFiles)].map((fp) => ({
    label: path.relative(absRoot, fp).replace(/\\/g, '/'),
    payload: JSON.parse(fs.readFileSync(fp, 'utf8'))
  }));
}

export function buildAnchoredDefectSpecs(lines, entry, currentHotspots = []) {
  const confirmed = Array.isArray(entry?.confirmedDefects) ? entry.confirmedDefects : [];
  const specs = [];
  const findLineByAnchorOrPattern = (item) => {
    if (item.anchor) {
      const hit = currentHotspots.find((h) => h.anchor === item.anchor);
      if (hit) return Number(String(hit.lines).split('-')[0]) || 1;
    }
    const pat = normalizeCodePatternForAnchor(item.pattern || '');
    if (pat.length >= 6) {
      const idx = lines.findIndex((ln) => normalizeCodePatternForAnchor(ln).includes(pat.slice(0, 42)));
      if (idx !== -1) return idx + 1;
    }
    const sameRuleHit = currentHotspots.find((h) => h.rule === item.rule);
    if (sameRuleHit) return Number(String(sameRuleHit.lines).split('-')[0]) || 1;
    return Number(String(item.lines || '1').split('-')[0]) || 1;
  };
  for (const cd of confirmed) {
    const lineNo = Math.min(lines.length, Math.max(1, findLineByAnchorOrPattern(cd)));
    const from = Math.max(1, lineNo - 3), to = Math.min(lines.length, lineNo + 3);
    const win = [];
    for (let ln = from; ln <= to; ln++) win.push(`${ln === lineNo ? '>' : ' '}L${ln}: ${(lines[ln - 1] || '').slice(0, 125)}`);
    specs.push({ rule: cd.rule, anchor: cd.anchor || `${cd.rule}@L${lineNo}`, resolvedLine: lineNo, defectSummary: cd.summary || 'Confirmed UX defect', codeWindow: win.join('\n') });
  }
  if (specs.length === 0 && entry?.status === 'OPEN_ISSUES') {
    specs.push({
      rule: 'SEMANTIC_DEFECT', anchor: 'SEMANTIC_DEFECT@File', resolvedLine: 1,
      defectSummary: String(entry.notes || '').replace(/^\[[A-Z_]+\|[^\]]+\]\s*/, ''),
      ...(entry.prescribedFix ? { prescribedFix: entry.prescribedFix } : {})
    });
  }
  return specs;
}

export function buildReadyFixerDispatchPrompts(absRoot, shards, scannedMap, ledger) {
  const uxCmd = resolveCliCommand(absRoot, 'ux-scan.js');
  return shards.map((sh) => {
    const files = sh.exclusiveWriteFiles || sh.files || [];
    const sampleFile = files[0] || 'src/components/Example.tsx';
    const defectBullets = files.map((rel) => {
      const ent = ledger?.entries?.[rel], sf = scannedMap.get(rel), disps = extractInheritedRuleDispositions(ent);
      const notDefect = Object.entries(disps).filter(([k, v]) => !k.includes('#') && (v.status === 'FALSE_POSITIVE' || v.status === 'ARCH_EXCEPTION')).map(([k]) => k);
      const deferred = Object.entries(disps).filter(([k, v]) => !k.includes('#') && v.status === 'DEFERRED').map(([k]) => k);
      const summary = ent?.status === 'OPEN_ISSUES' ? String(ent.notes || '').replace(/^\[[A-Z_]+\|[^\]]+\]\s*/, '') : `${sf?.hotspots?.length || 0} static hotspot(s)`;
      return `- ${rel}: FIX [${summary}]${notDefect.length ? ` | SKIP NOT_A_DEFECT=[${notDefect.join(',')}]` : ''}${deferred.length ? ` | SKIP DEFERRED=[${deferred.join(',')}]` : ''}`;
    });
    const verdictOut = `.ux/shard-verdicts-${sh.shardId}.json`;
    return {
      shardId: sh.shardId, executionOrder: sh.executionOrder, exclusiveWriteFiles: files, verdictOutputFile: verdictOut,
      readySubagentPrompt: [
        `[UX Mode A Fixer - ${sh.shardId}] Exclusive write mutex: ONLY edit [${files.join(', ')}]. NEVER delete eslint-disable/@ts-expect-error directives or touch files outside this list!`,
        `1. Run: ${uxCmd} --shard-context ${sh.shardId}`,
        ...defectBullets,
        `2. After editing, run: ${uxCmd} --verify-fix ${files.join(',')}`,
        `3. Write "${verdictOut}" (1-item schema: {"verdicts":[{"file":"${sampleFile}","outcome":"CLEAN","modified":true,"rulesFixed":["RULE"],"summary":"fixed","hotspots":[]}],"sharedWriteProposals":[]})`,
        `4. MANDATORY SELF-CHECK: Run "${uxCmd} --validate-verdicts ${verdictOut}" (EXIT=0) before returning!`
      ].join('\n')
    };
  });
}

export function buildFinalJudgeDispatchPrompt(absRoot, missingJudgeFiles, rejudgeScope = 'full-diff') {
  const uxCmd = resolveCliCommand(absRoot, 'ux-scan.js');
  const verdictOut = '.ux/verdicts-judge.json';
  const f0 = missingJudgeFiles[0] || 'src/PageA.tsx';
  const scopePreview = missingJudgeFiles.length <= 3
    ? missingJudgeFiles.join(' ')
    : `${missingJudgeFiles.slice(0, 2).join(' ')} (+${missingJudgeFiles.length - 2} more in report.missingJudgeFiles)`;
  return {
    role: 'final-judge-readonly',
    rejudgeScope,
    targetFileCount: missingJudgeFiles.length,
    verdictOutputFile: verdictOut,
    readyJudgePrompt: [
      `[Stage 3 Final Judge | ${rejudgeScope} | ${missingJudgeFiles.length} files] Read-only review git diff HEAD on ${scopePreview} vs R1-R6.`,
      `1. Write "${verdictOut}": {"judgePassFiles":["${f0}"],"judgeNotes":"Verified R1-R6"} (add "prescribedFixes":[{"file":"<path>","rule":"ID","targetSnippet":"<old>","replacementSnippet":"<new>","rationale":"<why>"}] only on rejections).`,
      `2. Run "${uxCmd} --validate-verdicts ${verdictOut}" (EXIT=0 required) before return!`
    ].join('\n')
  };
}
