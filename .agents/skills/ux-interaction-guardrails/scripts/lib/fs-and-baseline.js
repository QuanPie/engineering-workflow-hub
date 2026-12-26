import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SKILL_VERSION, SETS } from './catalog.js';

export function readJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

export function findExecutableOnPath(binName) {
  const pathEnv = process.env.PATH || '';
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const full = path.join(dir, binName + ext);
      try { if (fs.existsSync(full) && fs.statSync(full).isFile()) return full; } catch {}
    }
  }
  return null;
}

export function isIgnoredOrNestedWorktreeDir(dirName, fullDirPath, scanRootDir) {
  if (SETS.ignoreDirs.has(dirName)) return true;
  if (dirName.startsWith('.worktree') || dirName.startsWith('worktree-')) return true;
  if (scanRootDir && path.resolve(fullDirPath) !== path.resolve(scanRootDir)) {
    try {
      if (fs.existsSync(path.join(fullDirPath, '.git'))) return true;
    } catch {}
  }
  return false;
}
export function isTargetUiFile(filePath) {
  const base = path.basename(filePath);
  return SETS.uiExts.has(path.extname(base)) && !/\.(test|spec|stories)\.[^.]+$/.test(base);
}

export function walkUiFiles(targetPath, maxFiles = 2500) {
  const results = [];
  if (!fs.existsSync(targetPath)) return results;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return isTargetUiFile(targetPath) ? [path.resolve(targetPath)] : [];

  const rootAbs = path.resolve(targetPath);
  const stack = [rootAbs];
  while (stack.length > 0 && results.length < maxFiles) {
    const cur = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (!isIgnoredOrNestedWorktreeDir(ent.name, full, rootAbs)) stack.push(full);
      } else if (ent.isFile() && isTargetUiFile(full)) {
        results.push(full);
      }
    }
  }
  return results.sort();
}

export function resolveGitChangedFiles(cwd, sinceRef = null) {
  const files = new Set();
  let gitRoot = path.resolve(cwd);
  try {
    if (sinceRef && !/^[A-Za-z0-9._/~^-]+$/.test(sinceRef)) return [];
    const gitOpts = { cwd, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] };
    gitRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], gitOpts).trim();
    const rootOpts = { ...gitOpts, cwd: gitRoot };
    if (sinceRef) {
      const diffOut = execFileSync('git', ['diff', '--name-only', '--diff-filter=ACMR', sinceRef, '--'], rootOpts);
      diffOut.split(/\r?\n/).filter(Boolean).forEach((rel) => files.add(path.join(gitRoot, rel)));
    } else {
      const statusOut = execFileSync('git', ['status', '--porcelain'], rootOpts);
      for (const line of statusOut.split(/\r?\n/)) {
        if (!line || line.length < 4) continue;
        const xy = line.slice(0, 2);
        if (xy.includes('D')) continue;
        let rel = line.slice(3).trim();
        if (rel.includes(' -> ')) rel = rel.split(' -> ').pop().trim();
        files.add(path.join(gitRoot, rel.replace(/^"|"$/g, '')));
      }
    }
    const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], rootOpts);
    untracked.split(/\r?\n/).filter(Boolean).forEach((rel) => files.add(path.join(gitRoot, rel)));
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    const relSegs = path.relative(gitRoot, f).split(path.sep);
    if (relSegs.some((seg) => SETS.ignoreDirs.has(seg) || seg.startsWith('.worktree'))) continue;
    if (!fs.existsSync(f)) continue;
    const st = fs.statSync(f);
    if (st.isDirectory()) out.push(...walkUiFiles(f));
    else if (st.isFile() && isTargetUiFile(f)) out.push(path.resolve(f));
  }
  return [...new Set(out)].sort();
}

export function findRepoRoot(startPath, explicitCfgPath = null) {
  if (explicitCfgPath) {
    const absCfg = path.resolve(explicitCfgPath);
    if (path.basename(path.dirname(absCfg)) === '.ux') return path.dirname(path.dirname(absCfg));
  }
  let cur = path.resolve(startPath || process.cwd());
  if (fs.existsSync(cur) && fs.statSync(cur).isFile()) cur = path.dirname(cur);

  let highestPkgDir = null;
  let probe = cur;
  for (let depth = 0; depth < 12; depth++) {
    if (
      fs.existsSync(path.join(probe, '.ux', 'env-profile.json')) ||
      fs.existsSync(path.join(probe, 'docs', 'ux-guidelines.md')) ||
      fs.existsSync(path.join(probe, '.ux-guidelines.md')) ||
      fs.existsSync(path.join(probe, 'pnpm-workspace.yaml')) ||
      fs.existsSync(path.join(probe, '.git'))
    ) {
      return probe;
    }
    if (fs.existsSync(path.join(probe, 'package.json'))) highestPkgDir = probe;
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  return highestPkgDir || cur;
}

export function parseSemver(v) {
  const m = String(v || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export function classifySemverUpgrade(baselineVer, currentVer) {
  const b = parseSemver(baselineVer);
  const c = parseSemver(currentVer);
  if (!b || !c || c[0] > b[0]) return 'major-reconcile-exceptions';
  if (c[0] === b[0] && c[1] > b[1]) return 'minor-additive';
  if (c[0] === b[0] && c[1] === b[1] && c[2] > b[2]) return 'patch-silent';
  return 'none';
}

export function inspectBaselineGuidelines(rootDir) {
  for (const rel of ['docs/ux-guidelines.md', '.ux-guidelines.md']) {
    const p = path.join(rootDir, rel);
    if (!fs.existsSync(p)) continue;
    try {
      const txt = fs.readFileSync(p, 'utf8');
      const isDesktopOnly = /desktop[-\s]?only|no\s+mobile|mobile\s*:\s*false|不含行動端|純桌機|僅桌機/i.test(txt);
      const verMatch = txt.match(/baseline-skill-version\s*:\s*["']?([0-9]+\.[0-9]+\.[0-9]+)["']?/i);
      const polMatch = txt.match(/theme-polarity\s*:\s*["']?(dark|light|dual)["']?/i);
      const bVer = verMatch ? verMatch[1] : '8.1.0';
      const hasExceptions = /(?:Tuning\s+Log|Exceptions?|Overrides?)/i.test(txt);
      return {
        exists: true,
        path: rel,
        desktopOnly: isDesktopOnly,
        declaredPolarity: polMatch ? polMatch[1].toLowerCase() : null,
        baselineSkillVersion: bVer,
        currentSkillVersion: SKILL_VERSION,
        upgradeLevel: classifySemverUpgrade(bVer, SKILL_VERSION),
        hasRecordedExceptions: hasExceptions
      };
    } catch {}
  }
  return {
    exists: false,
    path: null,
    desktopOnly: false,
    declaredPolarity: null,
    baselineSkillVersion: null,
    currentSkillVersion: SKILL_VERSION,
    upgradeLevel: 'none',
    hasRecordedExceptions: false
  };
}

export function buildSubagentPromptBrief(rootDir, profile, options = {}) {
  const absRoot = path.resolve(rootDir);
  const maxChars = options.maxChars || 1050;
  const bullets = [];
  const mv = profile?.techStack?.majorVersions || {};
  const stackPairs = Object.entries(mv).map(([k, v]) => `${k}@${v}`).slice(0, 8);
  const styling = profile?.techStack?.uiStylingSystem || 'unknown';
  bullets.push(`[STACK] ${stackPairs.join(', ') || profile?.framework || 'web'} | router=${profile?.techStack?.router || 'none'} | styling=${styling} | polarity=${profile?.themePolarity || 'light'} | touchExempt=${Boolean(profile?.desktopOnlyTouchExempt)}.`);

  if (options.r6DegradedToDom || styling === 'antd-css-in-js' || styling === 'css-modules-or-styled') {
    bullets.push(`[R6_NON_TAILWIND] Static Tailwind contrast regexes have low/0% coverage on ${styling}; verify R6 via inline tokens/Button types and require parallel-subagent --dom-only getComputedStyle for rendered contrast.`);
  }
  if (Array.isArray(profile?.projectConventions) && profile.projectConventions.length > 0) {
    for (const conv of profile.projectConventions.slice(0, 3)) {
      const clean = String(conv).trim().replace(/\s+/g, ' ');
      if (clean.length <= 140) bullets.push(`[CONVENTION] ${clean}`);
    }
  }
  // Note: scopedIgnores are injected losslessly per-shard inside --shard-context (shardScopedIgnores) so global brief never truncates!
  for (const rel of ['docs/ux-guidelines.md', '.ux-guidelines.md']) {
    const p = path.join(absRoot, rel);
    if (!fs.existsSync(p)) continue;
    try {
      const raw = fs.readFileSync(p, 'utf8').replace(/^---[\s\S]*?---\s*/, '');
      const keyLines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^[-*]\s+/.test(l) && /(?:Modal|Drawer|Grid|dirty|setFieldsValue|onValuesChange|popstate|Primary|CTA|contrast|canonical|slot|ErrorBoundary|table)/i.test(l))
        .slice(0, 4)
        .map((l) => l.replace(/^[-*]\s+/, '').replace(/\*\*/g, '').replace(/\s+/g, ' '));
      for (const kl of keyLines) {
        // Complete-clause trim at sentence/semicolon boundary if single bullet is huge; never cut mid-word!
        const safeLine = kl.length <= 130 ? kl : (kl.slice(0, 127).replace(/\s+\S*$/, '') + '...');
        bullets.push(`[GUIDELINE] ${safeLine}`);
      }
      break;
    } catch {}
  }

  const roleStr = profile?.rolePreset?.primaryRole ? `[ROLE] ${profile.rolePreset.primaryRole} (${profile.rolePreset.domainMode || 'standard'}) ` : '';
  const schemaLine = `${roleStr}[VERDICT_JSON] Write .ux/shard-verdicts-<shardId>.json & MUST run --validate-verdicts before return: { "verdicts": [{ "file": "<path>", "outcome": "CLEAN|DEFERRED_OUT_OF_SCOPE|CONFIRMED_DEFECT", "modified": false, "summary": "<note>", "rulesFixed": [], "hotspots": [{ "rule": "<ID>", "anchor": "<anchor>", "disposition": "NOT_A_DEFECT|DEFERRED_OUT_OF_SCOPE|CONFIRMED_DEFECT", "reason": "<>=10 chars>" }] }], "sharedWriteProposals": [] }`;
  const sentinel = '[END_BRIEF]';
  const accepted = [];
  let used = schemaLine.length + sentinel.length + 2;
  let omittedBullets = 0;
  for (const b of bullets) {
    if (used + b.length + 1 <= maxChars) {
      accepted.push(b);
      used += b.length + 1;
    } else {
      omittedBullets += 1;
    }
  }
  accepted.push(schemaLine, sentinel);
  const text = accepted.join('\n');
  return {
    text,
    meta: {
      charLength: text.length,
      bulletCount: accepted.length - 1,
      omittedBullets,
      hasEndSentinel: text.endsWith(sentinel)
    }
  };
}

export function syncBaselineHeaderVersionIfSafe(rootDir) {
  const info = inspectBaselineGuidelines(rootDir);
  if (!info.exists || !info.path) return info;
  if (info.upgradeLevel === 'minor-additive' || info.upgradeLevel === 'patch-silent') {
    const full = path.join(path.resolve(rootDir), info.path);
    try {
      const txt = fs.readFileSync(full, 'utf8');
      if (/baseline-skill-version\s*:/i.test(txt)) {
        const updated = txt.replace(/(baseline-skill-version\s*:\s*["']?)[0-9]+\.[0-9]+\.[0-9]+(["']?)/i, `$1${SKILL_VERSION}$2`);
        if (updated !== txt) fs.writeFileSync(full, updated, 'utf8');
      }
      return inspectBaselineGuidelines(rootDir);
    } catch {}
  }
  return info;
}
