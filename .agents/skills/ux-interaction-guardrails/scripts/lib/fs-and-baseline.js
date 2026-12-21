import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { SKILL_VERSION, SETS } from './catalog.js';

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
      const isDesktopOnly = /不含行動端|不支援行動端|純桌機|僅桌機|desktop[-\s]?only|no\s+mobile|mobile\s*:\s*false/i.test(txt);
      const verMatch = txt.match(/baseline-skill-version\s*:\s*["']?([0-9]+\.[0-9]+\.[0-9]+)["']?/i);
      const bVer = verMatch ? verMatch[1] : '8.1.0';
      const hasExceptions = /(?:Tuning\s+Log|Exceptions?|例外|特例|Overrides?)/i.test(txt);
      return {
        exists: true,
        path: rel,
        desktopOnly: isDesktopOnly,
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
    baselineSkillVersion: null,
    currentSkillVersion: SKILL_VERSION,
    upgradeLevel: 'none',
    hasRecordedExceptions: false
  };
}

export function readJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function hasCmd(cmd) {
  try { execSync(`${cmd} --version`, { stdio: 'ignore', timeout: 1500 }); return true; } catch { return false; }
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

  const stack = [path.resolve(targetPath)];
  while (stack.length > 0 && results.length < maxFiles) {
    const cur = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (ent.name.startsWith('.') && ent.name !== '.' && SETS.ignoreDirs.has(ent.name)) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (!SETS.ignoreDirs.has(ent.name)) stack.push(full);
      } else if (ent.isFile() && isTargetUiFile(full)) {
        results.push(full);
      }
    }
  }
  return results.sort();
}

export function resolveGitChangedFiles(cwd, sinceRef = null) {
  const files = new Set();
  try {
    const gitRoot = execSync('git rev-parse --show-toplevel', { cwd, encoding: 'utf8', timeout: 3000 }).trim();
    if (sinceRef) {
      const diffOut = execSync(`git diff --name-only ${sinceRef}`, { cwd: gitRoot, encoding: 'utf8', timeout: 3000 });
      diffOut.split(/\r?\n/).filter(Boolean).forEach((rel) => files.add(path.join(gitRoot, rel)));
    } else {
      const statusOut = execSync('git status --porcelain', { cwd: gitRoot, encoding: 'utf8', timeout: 3000 });
      for (const line of statusOut.split(/\r?\n/)) {
        if (!line || line.length < 4) continue;
        let rel = line.slice(3).trim();
        if (rel.includes(' -> ')) rel = rel.split(' -> ').pop().trim();
        files.add(path.join(gitRoot, rel.replace(/^"|"$/g, '')));
      }
    }
    const untracked = execSync('git ls-files --others --exclude-standard', { cwd: gitRoot, encoding: 'utf8', timeout: 3000 });
    untracked.split(/\r?\n/).filter(Boolean).forEach((rel) => files.add(path.join(gitRoot, rel)));
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    const st = fs.statSync(f);
    if (st.isDirectory()) out.push(...walkUiFiles(f));
    else if (st.isFile() && isTargetUiFile(f)) out.push(path.resolve(f));
  }
  return [...new Set(out)].sort();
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

export function scanUrlSyncHooks(rootDir, sourceRoots) {
  const absRoot = path.resolve(rootDir);
  const hooks = [];
  for (const sr of (sourceRoots && sourceRoots.length ? sourceRoots : ['.'])) {
    const startDir = path.join(absRoot, sr);
    if (!fs.existsSync(startDir)) continue;
    const stack = [startDir];
    let visited = 0;
    while (stack.length > 0 && visited < 1200) {
      const cur = stack.pop();
      let ents = [];
      try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
      for (const ent of ents) {
        if (SETS.ignoreDirs.has(ent.name)) continue;
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) {
          stack.push(full);
        } else if (ent.isFile() && /\.(?:ts|tsx|js|jsx|vue)$/i.test(ent.name) && !/\.(?:test|spec|d)\./i.test(ent.name)) {
          visited += 1;
          try {
            const txt = fs.readFileSync(full, 'utf8');
            if (!/\bpopstate\b|\bhistory\.(?:pushState|replaceState)\b/.test(txt)) continue;
            const rel = path.relative(absRoot, full).replace(/\\/g, '/');
            const ls = txt.split(/\r?\n/);
            const sigs = [];
            let firstLine = 1;
            for (let idx = 0; idx < ls.length; idx++) {
              if (/\bpopstate\b|\bhistory\.(?:pushState|replaceState)\b/.test(ls[idx])) {
                if (sigs.length === 0) firstLine = idx + 1;
                if (/\bpopstate\b/.test(ls[idx]) && !sigs.includes('popstate')) sigs.push('popstate');
                if (/\bpushState\b/.test(ls[idx]) && !sigs.includes('pushState')) sigs.push('pushState');
                if (/\breplaceState\b/.test(ls[idx]) && !sigs.includes('replaceState')) sigs.push('replaceState');
              }
            }
            hooks.push(`${rel}:${firstLine} (${sigs.join('+')})`);
          } catch {}
        }
      }
    }
  }
  return hooks.sort();
}


export function findRepoRoot(startPath, explicitCfgPath = null) {
  if (explicitCfgPath) {
    const absCfg = path.resolve(explicitCfgPath);
    if (path.basename(path.dirname(absCfg)) === '.ux') {
      return path.dirname(path.dirname(absCfg));
    }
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
