/**
 * UX Interaction Guardrails v10.2: Fail-loud CLI flag & multi-file collector, HEAD locale baseline reader,
 * and low-cost git-diff suppression-directive / out-of-scope side-effect detector (G6).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { extractTsObjectKeyMap } from './ts-object-ast.js';

const KNOWN_VALUE_FLAGS = new Set([
  '--probe', '--out', '--config', '--shard-size', '--max-shards', '--since', '--files',
  '--shard-context', '--verify-fix', '--apply-verdicts', '--verdicts-file', '--validate-verdicts',
  '--write-verdict', '--merge-shared-writes', '--gate-timeout-ms', '--extend-session', '--lead-fix',
  '--role-preset', '--switch-mode', '--reason', '--shard', '--mark-audited', '--mark-judge-pass',
  '--mark-open', '--mark-confirmed-defect', '--mark-false-positive', '--mark-arch-exception',
  '--mark-deferred', '--allow-exception', '--notes', '--modified-files', '--scope', '--mode'
]);

const KNOWN_BOOL_FLAGS = new Set([
  '--self-test', '--help', '-h', '--merge-shard-verdicts', '--prescribed-only', '--start-session',
  '--run-gates', '--allow-skipped-gates', '--dry-run', '--allow-asymmetric', '--strict-preexisting-locales',
  '--allow-directive-edits', '--summary', '-s', '--skip-gate-baseline', '--require-full-judge',
  '--migrate-ledger', '--verify-convergence', '--audit-only', '--skip-judge', '--browser-verified',
  '--modified', '--sync-profile', '--changed', '--strict-titles', '--force-rescan', '--deep-all',
  '--compact', '--full-json', '--include-low'
]);

const PRIMARY_COMMAND_GROUPS = [
  ['--probe'], ['--start-session'], ['--extend-session'], ['--switch-mode'], ['--run-gates'],
  ['--migrate-ledger'], ['--write-verdict'], ['--validate-verdicts'], ['--merge-shared-writes'],
  ['--verdicts-file', '--apply-verdicts', '--merge-shard-verdicts'], ['--lead-fix'], ['--verify-fix'],
  ['--shard-context'], ['--mark-audited'], ['--mark-judge-pass'], ['--mark-open', '--mark-confirmed-defect'],
  ['--verify-convergence']
];

export function validateCliFlagsAndCollectMultiArgs(args) {
  const unknownFlags = [];
  for (const a of args) {
    if (!a.startsWith('-')) continue;
    if (a === '-') continue;
    if (!KNOWN_VALUE_FLAGS.has(a) && !KNOWN_BOOL_FLAGS.has(a)) unknownFlags.push(a);
  }
  if (unknownFlags.length > 0) {
    return { ok: false, errorCode: 'UNKNOWN_CLI_FLAG_FAIL_LOUD', unknownFlags, error: `Unknown CLI flag(s): ${unknownFlags.join(', ')}. Run --help for supported flags.` };
  }

  const activeGroups = [];
  for (const grp of PRIMARY_COMMAND_GROUPS) {
    const hit = grp.find((f) => args.includes(f));
    if (hit) activeGroups.push(hit);
  }
  if (activeGroups.length > 1) {
    return {
      ok: false,
      errorCode: 'CONFLICTING_MULTI_COMMAND_FLAGS_FAIL_LOUD',
      conflictingFlags: activeGroups,
      error: `Mutually-exclusive primary commands [${activeGroups.join(', ')}] cannot be combined in one invocation (prevents silent partial execution). Run each command separately.`
    };
  }

  const collectRepeatedAndGlobValues = (flagNames) => {
    const values = [];
    const consumedIdx = new Set();
    for (let i = 0; i < args.length; i++) {
      if (!flagNames.includes(args[i])) continue;
      consumedIdx.add(i);
      let j = i + 1;
      while (j < args.length && !args[j].startsWith('-')) {
        values.push(args[j]);
        consumedIdx.add(j);
        j += 1;
      }
    }
    return { values, consumedIdx };
  };

  const verdictArgs = collectRepeatedAndGlobValues(['--verdicts-file', '--apply-verdicts']);
  const markAuditedArgs = collectRepeatedAndGlobValues(['--mark-audited']);
  const markJudgeArgs = collectRepeatedAndGlobValues(['--mark-judge-pass']);
  const markOpenArgs = collectRepeatedAndGlobValues(['--mark-open', '--mark-confirmed-defect']);
  return {
    ok: true,
    verdictInputList: verdictArgs.values,
    verdictConsumedIdx: verdictArgs.consumedIdx,
    markAuditedCsv: markAuditedArgs.values.join(','),
    markJudgeCsv: markJudgeArgs.values.join(','),
    markOpenCsv: markOpenArgs.values.join(',')
  };
}

export function readGitHeadLocaleKeys(absRoot, relPath) {
  try {
    const raw = execFileSync('git', ['show', `HEAD:${relPath}`], {
      cwd: absRoot, encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore']
    });
    if (relPath.endsWith('.json')) {
      const parsed = JSON.parse(raw || '{}');
      const keys = new Set();
      const walk = (o, pref) => {
        if (!o || typeof o !== 'object' || Array.isArray(o)) return;
        for (const [k, v] of Object.entries(o)) {
          const fp = pref ? `${pref}.${k}` : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, fp);
          else keys.add(fp);
        }
      };
      walk(parsed, '');
      return { inHead: true, keys };
    }
    return { inHead: true, keys: extractTsObjectKeyMap(raw).keys };
  } catch {
    return { inHead: false, keys: null };
  }
}

export function listCurrentGitDirtyRelPaths(absRoot) {
  try {
    const out = execFileSync('git', ['status', '--porcelain'], {
      cwd: absRoot, encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore']
    });
    const rels = [];
    for (const ln of out.split(/\r?\n/)) {
      if (!ln || ln.length < 4 || ln.slice(0, 2).includes('D')) continue;
      let rel = ln.slice(3).trim();
      if (rel.includes(' -> ')) rel = rel.split(' -> ').pop().trim();
      rel = rel.replace(/^"|"$/g, '').replace(/\\/g, '/');
      if (rel && !rel.startsWith('.ux/')) rels.push(rel);
    }
    return rels;
  } catch {
    return [];
  }
}

const DIRECTIVE_TOKEN_RE = /\b(eslint-disable(?:-next-line|-line)?|@ts-expect-error|@ts-ignore|@ts-nocheck|biome-ignore|oxlint-disable|stylelint-disable)\b/g;
const SOURCE_CODE_REL_RE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/i;

function countDirectivesByKind(lines) {
  const counts = new Map();
  for (const ln of lines) {
    for (const m of ln.matchAll(DIRECTIVE_TOKEN_RE)) {
      const k = m[1];
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return counts;
}

export function inspectSessionSideEffectsAndDirectives(absRoot, ledger = null, pinnedPlan = null, options = {}) {
  const preDirty = new Set(Array.isArray(ledger?.preExistingGitDirtyFiles) ? ledger.preExistingGitDirtyFiles : []);
  const entries = ledger?.entries || {};
  const sharedSet = new Set(pinnedPlan?.sharedWriteFiles || []);
  const pinnedWriteSet = pinnedPlan?.shards
    ? new Set(Object.values(pinnedPlan.shards).flatMap((s) => s.exclusiveWriteFiles || []))
    : null;

  let diffText = '';
  try {
    const scopeArgs = Array.isArray(options.onlyFiles) && options.onlyFiles.length > 0 ? ['--', ...options.onlyFiles] : [];
    diffText = execFileSync('git', ['diff', '-U0', 'HEAD', ...scopeArgs], {
      cwd: absRoot, encoding: 'utf8', timeout: 3500, stdio: ['ignore', 'pipe', 'ignore']
    });
  } catch {
    return { clean: true, directiveTamperFindings: [], undeclaredOutOfScopeEdits: [] };
  }
  if (!diffText.trim()) return { clean: true, directiveTamperFindings: [], undeclaredOutOfScopeEdits: [] };

  const byFile = new Map();
  let curFile = null;
  for (const ln of diffText.split(/\r?\n/)) {
    if (ln.startsWith('+++ b/')) {
      curFile = ln.slice(6).trim();
      if (!byFile.has(curFile)) byFile.set(curFile, { minus: [], plus: [] });
      continue;
    }
    if (!curFile || ln.startsWith('--- ') || ln.startsWith('@@')) continue;
    if (ln.startsWith('-')) byFile.get(curFile).minus.push(ln.slice(1));
    else if (ln.startsWith('+')) byFile.get(curFile).plus.push(ln.slice(1));
  }

  const directiveTamperFindings = [];
  const undeclaredOutOfScopeEdits = [];
  for (const [rel, hunk] of byFile.entries()) {
    if (rel.startsWith('.ux/') || !SOURCE_CODE_REL_RE.test(rel)) continue;
    if (preDirty.has(rel) && !entries[rel]?.modifiedInSession) continue;
    const ent = entries[rel];
    const leadBlessed = ent?.actor === 'lead-direct';
    const outOfMutex = Boolean(pinnedWriteSet && !pinnedWriteSet.has(rel) && !sharedSet.has(rel) && !leadBlessed);

    const mCounts = countDirectivesByKind(hunk.minus);
    const pCounts = countDirectivesByKind(hunk.plus);
    const allDirs = new Set([...mCounts.keys(), ...pCounts.keys()]);
    for (const dir of allDirs) {
      const before = mCounts.get(dir) || 0, after = pCounts.get(dir) || 0;
      if (after < before && !leadBlessed) {
        const sample = hunk.minus.find((l) => l.includes(dir))?.trim().slice(0, 110) || dir;
        directiveTamperFindings.push({ file: rel, kind: 'DIRECTIVE_DELETED', directive: dir, deletedCount: before - after, outOfMutex, sample });
      } else if (after > before && !leadBlessed) {
        const sample = hunk.plus.find((l) => l.includes(dir))?.trim().slice(0, 110) || dir;
        directiveTamperFindings.push({ file: rel, kind: 'DIRECTIVE_ADDED', directive: dir, addedCount: after - before, outOfMutex, sample });
      }
    }

    const isNonUiCode = /\.[cm]?[jt]s$/i.test(rel) && !/\.(?:tsx|jsx)$/i.test(rel);
    if (isNonUiCode && outOfMutex && !ent) {
      undeclaredOutOfScopeEdits.push({ file: rel, reason: 'out-of-shard-non-ui-file-modified-without-verdict' });
    }
  }

  return {
    clean: directiveTamperFindings.length === 0 && undeclaredOutOfScopeEdits.length === 0,
    directiveTamperFindings,
    undeclaredOutOfScopeEdits
  };
}
