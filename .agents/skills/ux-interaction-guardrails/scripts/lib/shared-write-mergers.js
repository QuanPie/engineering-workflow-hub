/**
 * UX Interaction Guardrails: Shared-write i18n/token descriptor probing and AST-safe JSON/TS/CSS key merging.
 */
import fs from 'node:fs';
import path from 'node:path';
import { formatWorkspaceScriptCommand } from './repo-discovery.js';
import { isIgnoredOrNestedWorktreeDir } from './fs-and-baseline.js';
import { extractTsObjectKeyMap } from './ts-object-ast.js';

export const ALLOWED_SHARED_FILE_RE = /(?:^|\/)((?:locales|i18n|messages|translations)\/[^/]+\.(?:json|ts|js)|(?:theme|tokens|design-tokens|variables|globals)\.(?:ts|js|css|json))$/i;
const SAFE_UNQUOTED_ASCII_IDENT_RE = /^(?!default$|export$|const$|let$|var$|return$|function$|class$)[A-Za-z_$][A-Za-z0-9_$]*$/;

export function classifySharedResourceFormat(absFile, rel) {
  let content = '';
  try { content = fs.existsSync(absFile) ? fs.readFileSync(absFile, 'utf8') : ''; } catch {}
  if (rel.endsWith('.css')) return { file: rel, format: 'css-variables', mergeOp: 'entries-merge' };
  if (rel.endsWith('.json')) {
    let flat = false;
    try { flat = Object.keys(JSON.parse(content || '{}')).some((k) => k.includes('.')); } catch {}
    return { file: rel, format: flat ? 'json-flat' : 'json-nested', mergeOp: 'entries-merge' };
  }
  return { file: rel, format: extractTsObjectKeyMap(content).preferFlat ? 'ts-export-object-flat' : 'ts-export-object-nested', mergeOp: 'entries-merge' };
}

export function detectSharedWriteResources(repoRoot, sourceRoots = ['.']) {
  return inspectSharedWriteDescriptors(repoRoot, sourceRoots).map((d) => d.file);
}

export function inspectSharedWriteDescriptors(repoRoot, sourceRoots = ['.']) {
  const absRoot = path.resolve(repoRoot), found = new Map();
  for (const sr of (sourceRoots && sourceRoots.length ? sourceRoots : ['.'])) {
    const start = path.join(absRoot, sr);
    if (!fs.existsSync(start) || !fs.statSync(start).isDirectory()) continue;
    const stack = [start];
    let seen = 0;
    while (stack.length > 0 && seen < 600 && found.size < 24) {
      const cur = stack.pop();
      let ents = [];
      try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
      for (const ent of ents) {
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) {
          if (!isIgnoredOrNestedWorktreeDir(ent.name, full, absRoot)) stack.push(full);
        } else if (ent.isFile()) {
          seen += 1;
          const rel = path.relative(absRoot, full).replace(/\\/g, '/');
          if (ALLOWED_SHARED_FILE_RE.test(rel) && !found.has(rel)) found.set(rel, classifySharedResourceFormat(full, rel));
        }
      }
    }
  }
  return [...found.values()].sort((a, b) => (a.file < b.file ? -1 : 1));
}

function formatTsStr(val, q) {
  const s = String(val ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n');
  return q === "'" ? `'${s.replace(/'/g, "\\'")}'` : `"${s.replace(/"/g, '\\"')}"`;
}

function serializeTreeProps(treeObj, q, indentSpaces) {
  const pad = ' '.repeat(indentSpaces), lines = [];
  for (const [k, v] of Object.entries(treeObj)) {
    const kFmt = SAFE_UNQUOTED_ASCII_IDENT_RE.test(k) ? k : formatTsStr(k, q);
    if (v && typeof v === 'object' && !Array.isArray(v)) lines.push(`${pad}${kFmt}: {\n${serializeTreeProps(v, q, indentSpaces + 2)}\n${pad}},`);
    else lines.push(`${pad}${kFmt}: ${formatTsStr(v, q)},`);
  }
  return lines.join('\n');
}

export function mergeEntriesIntoTsObjectSource(rawSrc, entriesMap) {
  const src = rawSrc && rawSrc.trim() ? rawSrc : 'export default {\n} as const;\n';
  const q = (src.match(/'/g) || []).length >= (src.match(/"/g) || []).length ? "'" : '"';
  const parsed = extractTsObjectKeyMap(src);
  if (!parsed.ast) return { text: src, deduped: 0, conflicts: [], preExistingDuplicates: parsed.duplicateKeys };
  let deduped = 0;
  const conflicts = [], splicesByNode = new Map();
  const ensureBucket = (objNode, depth) => {
    if (!splicesByNode.has(objNode)) splicesByNode.set(objNode, { objNode, depth, tree: {} });
    return splicesByNode.get(objNode);
  };
  for (const [keyPath, rawVal] of Object.entries(entriesMap)) {
    const valStr = String(rawVal ?? '');
    if (parsed.valueMap.has(keyPath)) {
      const existingVal = String(parsed.valueMap.get(keyPath) ?? '');
      if (existingVal.trim() === valStr.trim()) deduped += 1;
      else conflicts.push({ key: keyPath, existing: existingVal, incoming: valStr });
      continue;
    }
    if (parsed.preferFlat || !keyPath.includes('.')) { ensureBucket(parsed.ast, 0).tree[keyPath] = valStr; continue; }
    const segs = keyPath.split('.');
    let curAst = parsed.ast, depth = 0, idx = 0;
    while (idx < segs.length - 1) {
      const hit = curAst.byKey.get(segs[idx]);
      if (hit && hit.kind === 'object') { curAst = hit.child; depth += 1; idx += 1; }
      else if (hit && hit.kind === 'scalar') { conflicts.push({ key: keyPath, existing: hit.scalarValue, incoming: valStr }); idx = -1; break; }
      else break;
    }
    if (idx === -1) continue;
    let curTree = ensureBucket(curAst, depth).tree;
    for (let j = idx; j < segs.length - 1; j++) {
      if (!curTree[segs[j]] || typeof curTree[segs[j]] !== 'object') curTree[segs[j]] = {};
      curTree = curTree[segs[j]];
    }
    const leaf = segs[segs.length - 1];
    if (leaf in curTree && String(curTree[leaf]).trim() !== valStr.trim()) conflicts.push({ key: keyPath, existing: curTree[leaf], incoming: valStr });
    else curTree[leaf] = valStr;
  }
  let out = src;
  for (const ed of [...splicesByNode.values()].sort((a, b) => b.objNode.closeTok.start - a.objNode.closeTok.start)) {
    const rendered = serializeTreeProps(ed.tree, q, (ed.depth + 1) * 2);
    if (!rendered) continue;
    const before = out.slice(0, ed.objNode.closeTok.start).trimEnd();
    const needComma = !before.endsWith('{') && !before.endsWith(',');
    out = `${before}${needComma ? ',' : ''}\n${rendered}\n${' '.repeat(ed.depth * 2)}${out.slice(ed.objNode.closeTok.start)}`;
  }
  return { text: out, deduped, conflicts, preExistingDuplicates: parsed.duplicateKeys, postMergeDuplicates: extractTsObjectKeyMap(out).duplicateKeys };
}

function setJsonKeyPreservingStyle(targetObj, keyPath, val, preferFlat) {
  if (preferFlat || !keyPath.includes('.')) {
    if (keyPath in targetObj) return String(targetObj[keyPath]).trim() === String(val).trim() ? { deduped: true } : { conflict: true, existing: targetObj[keyPath], incoming: val };
    targetObj[keyPath] = val;
    return { conflict: false };
  }
  const parts = keyPath.split('.');
  let cur = targetObj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof cur[parts[i]] !== 'object' || cur[parts[i]] === null) {
      if (cur[parts[i]] !== undefined) return { conflict: true, existing: cur[parts[i]], incoming: val };
      cur[parts[i]] = {};
    }
    cur = cur[parts[i]];
  }
  const leaf = parts[parts.length - 1];
  if (leaf in cur) return String(cur[leaf]).trim() === String(val).trim() ? { deduped: true } : { conflict: true, existing: cur[leaf], incoming: val };
  cur[leaf] = val;
  return { conflict: false };
}

export function applySharedWriteProposals(repoRoot, proposals = [], options = {}) {
  const dryRun = Boolean(options.dryRun);
  if (!Array.isArray(proposals) || proposals.length === 0) return { appliedFileCount: 0, appliedFiles: [], deduplicatedKeyCount: 0, keyConflicts: [], duplicateKeyErrors: [] };
  const absRoot = path.resolve(repoRoot), byTarget = new Map();
  for (const p of proposals) {
    const rawTarget = p?.targetFile || p?.file || p?.filePath || p?.path;
    if (!p || typeof rawTarget !== 'string' || !rawTarget.trim()) continue;
    const rel = path.relative(absRoot, path.resolve(absRoot, rawTarget.trim())).replace(/\\/g, '/');
    if (rel.startsWith('..') || path.isAbsolute(rel) || !ALLOWED_SHARED_FILE_RE.test(rel)) continue;
    if (!byTarget.has(rel)) byTarget.set(rel, []);
    byTarget.get(rel).push(p);
  }

  const stagedWrites = [], keyConflicts = [], duplicateKeyErrors = [];
  let deduplicatedKeyCount = 0;
  for (const [rel, list] of byTarget.entries()) {
    const full = path.join(absRoot, rel), mergedEntries = {}, seenInBatch = new Map();
    for (const prop of list) {
      for (const [k, v] of Object.entries(prop.entries || {})) {
        const normV = String(v ?? '').trim();
        if (seenInBatch.has(k)) {
          if (String(seenInBatch.get(k)).trim() === normV || prop.onConflict === 'prefer-first') deduplicatedKeyCount += 1;
          else keyConflicts.push({ file: rel, key: k, valueA: seenInBatch.get(k), valueB: v, source: 'cross-shard-proposal' });
          continue;
        }
        seenInBatch.set(k, v);
        mergedEntries[k] = v;
      }
    }
    if (rel.endsWith('.json')) {
      const existing = fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8') || '{}') : {};
      const preferFlat = Object.keys(existing).some((k) => k.includes('.'));
      for (const [k, v] of Object.entries(mergedEntries)) {
        const r = setJsonKeyPreservingStyle(existing, k, v, preferFlat);
        if (r.deduped) deduplicatedKeyCount += 1;
        else if (r.conflict) keyConflicts.push({ file: rel, key: k, valueA: r.existing, valueB: r.incoming, source: 'existing-file' });
      }
      stagedWrites.push({ rel, full, content: JSON.stringify(existing, null, 2) + '\n' });
    } else if (/\.[jt]s$/i.test(rel) && Object.keys(mergedEntries).length > 0) {
      const raw = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
      const tsRes = mergeEntriesIntoTsObjectSource(raw, mergedEntries);
      deduplicatedKeyCount += tsRes.deduped;
      for (const c of tsRes.conflicts) keyConflicts.push({ file: rel, key: c.key, valueA: c.existing, valueB: c.incoming, source: 'existing-file' });
      for (const d of [...(tsRes.preExistingDuplicates || []), ...(tsRes.postMergeDuplicates || [])]) duplicateKeyErrors.push({ file: rel, duplicateKey: d.fullPath });
      stagedWrites.push({ rel, full, content: tsRes.text });
    } else {
      let txt = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : (rel.endsWith('.css') ? ':root {\n}\n' : '');
      for (const [k, v] of Object.entries(mergedEntries)) {
        const cssVar = k.startsWith('--') ? k : `--${k}`;
        if (txt.includes(`${cssVar}:`)) { deduplicatedKeyCount += 1; continue; }
        txt = txt.includes('}') ? txt.replace(/\}(?![\s\S]*\})/, `  ${cssVar}: ${v};\n}`) : `${txt}\n${cssVar}: ${v};\n`;
      }
      for (const prop of list) {
        for (const ln of (Array.isArray(prop.lines) ? prop.lines : (prop.appendText ? [prop.appendText] : []))) {
          if (ln && !txt.includes(ln.trim())) txt = txt.trimEnd() + '\n' + ln + '\n';
        }
      }
      stagedWrites.push({ rel, full, content: txt });
    }
  }

  const appliedFiles = [];
  if (!dryRun && keyConflicts.length === 0 && duplicateKeyErrors.length === 0) {
    for (const sw of stagedWrites) { fs.mkdirSync(path.dirname(sw.full), { recursive: true }); fs.writeFileSync(sw.full, sw.content, 'utf8'); appliedFiles.push(sw.rel); }
  }
  return { appliedFileCount: appliedFiles.length, appliedFiles, deduplicatedKeyCount, keyConflicts, duplicateKeyErrors, dryRun };
}

const MUTATING_SCRIPT_FLAG_RE = /(?:^|\s)(?:--fix(?!-dry-run)|--write|-w)\b|\bprettier\s+.*?(?:--write|-w)\b/;

export function resolveSafeWorkspaceQualityGate(pm, relDir, scriptName, scriptsObj = {}) {
  const body = String(scriptsObj?.[scriptName] || '').trim();
  if (!body || /^(?:prettier|biome\s+format)\b/i.test(body)) return null;
  if (!MUTATING_SCRIPT_FLAG_RE.test(body)) return { cmd: formatWorkspaceScriptCommand(pm, relDir, scriptName), sanitized: false };
  for (const alt of [`${scriptName}:check`, `check:${scriptName}`, `${scriptName}:ci`, `${scriptName}:readonly`]) {
    if (scriptsObj[alt] && !MUTATING_SCRIPT_FLAG_RE.test(String(scriptsObj[alt]))) return { cmd: formatWorkspaceScriptCommand(pm, relDir, alt), sanitized: true, replacedMutatingScript: scriptName };
  }
  const cleanRel = String(relDir || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const prefix = !cleanRel
    ? (pm === 'bun' ? 'bun x' : (pm === 'pnpm' ? 'pnpm exec' : (pm === 'yarn' ? 'yarn' : 'npx --no-install')))
    : (pm === 'bun' ? `bun --cwd ${cleanRel} x` : (pm === 'pnpm' ? `pnpm --dir ${cleanRel} exec` : (pm === 'yarn' ? `yarn --cwd ${cleanRel}` : 'npx --no-install')));
  if (!cleanRel || pm !== 'npm') {
    if (/\beslint\b/.test(body)) return { cmd: `${prefix} eslint .`, sanitized: true, replacedMutatingScript: scriptName };
    if (/\bbiome\b/.test(body)) return { cmd: `${prefix} biome check .`, sanitized: true, replacedMutatingScript: scriptName };
    if (/\boxlint\b/.test(body)) return { cmd: `${prefix} oxlint .`, sanitized: true, replacedMutatingScript: scriptName };
  }
  return null;
}
