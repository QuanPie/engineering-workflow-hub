import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SETS, resolveCliCommand } from './catalog.js';
import { readJsonSafe, findExecutableOnPath, isIgnoredOrNestedWorktreeDir } from './fs-and-baseline.js';

export function formatWorkspaceScriptCommand(pm, relDir, scriptName) {
  const cleanRel = String(relDir || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleanRel) return pm === 'npm' ? `npm run ${scriptName}` : (pm === 'bun' ? `bun run ${scriptName}` : `${pm} ${scriptName}`);
  if (pm === 'bun') return `bun --cwd ${cleanRel} run ${scriptName}`;
  if (pm === 'pnpm') return `pnpm --dir ${cleanRel} run ${scriptName}`;
  if (pm === 'yarn') return `yarn --cwd ${cleanRel} ${scriptName}`;
  return `npm --prefix ${cleanRel} run ${scriptName}`;
}

export function formatWorkspaceTscCommand(pm, relDir) {
  const cleanRel = String(relDir || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleanRel) {
    if (pm === 'bun') return 'bun x tsc --noEmit';
    if (pm === 'pnpm') return 'pnpm exec tsc --noEmit';
    if (pm === 'yarn') return 'yarn tsc --noEmit';
    return 'npx --no-install tsc --noEmit';
  }
  if (pm === 'bun') return `bun --cwd ${cleanRel} x tsc --noEmit`;
  if (pm === 'pnpm') return `pnpm --dir ${cleanRel} exec tsc --noEmit`;
  if (pm === 'yarn') return `yarn --cwd ${cleanRel} tsc --noEmit`;
  return `npx --no-install tsc --noEmit -p ${cleanRel}/tsconfig.json`;
}

export function detectPackageManager(rootDir) {
  const rootPkg = readJsonSafe(path.join(rootDir, 'package.json'));
  const declaredPm = String(rootPkg?.packageManager || '').trim().toLowerCase();
  if (declaredPm.startsWith('bun@')) return 'bun';
  if (declaredPm.startsWith('pnpm@')) return 'pnpm';
  if (declaredPm.startsWith('yarn@')) return 'yarn';
  if (declaredPm.startsWith('npm@')) return 'npm';

  const bunLocks = ['bun.lock', 'bun.lockb'].map((f) => path.join(rootDir, f)).filter((p) => fs.existsSync(p));
  const hasBunfig = fs.existsSync(path.join(rootDir, 'bunfig.toml'));
  const pnpmLock = path.join(rootDir, 'pnpm-lock.yaml');
  const hasPnpmLock = fs.existsSync(pnpmLock);

  if (bunLocks.length > 0 && hasPnpmLock) {
    const bunMtime = Math.max(...bunLocks.map((p) => fs.statSync(p).mtimeMs));
    const pnpmMtime = fs.statSync(pnpmLock).mtimeMs;
    const scriptsBlob = JSON.stringify(rootPkg?.scripts || {});
    if (/\bbun\s+(?:run|--cwd|--filter)\b/.test(scriptsBlob) && !/\bpnpm\b/.test(scriptsBlob)) return 'bun';
    return bunMtime >= pnpmMtime ? 'bun' : 'pnpm';
  }
  if (bunLocks.length > 0 || hasBunfig) return 'bun';
  if (hasPnpmLock) return 'pnpm';
  if (fs.existsSync(path.join(rootDir, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(rootDir, 'package-lock.json'))) return 'npm';
  if (fs.existsSync(path.join(rootDir, 'pnpm-workspace.yaml'))) return 'pnpm';
  return 'npm';
}

export function parsePnpmWorkspaceCatalog(rootDir) {
  const catalog = {};
  const wsPath = path.join(rootDir, 'pnpm-workspace.yaml');
  if (!fs.existsSync(wsPath)) return catalog;
  try {
    const lines = fs.readFileSync(wsPath, 'utf8').split(/\r?\n/);
    for (const ln of lines) {
      const m = ln.match(/^\s*["']?(@?[A-Za-z0-9._/-]+)["']?\s*:\s*["']?([~^]?\d+\.[\d.A-Za-z-]+)["']?\s*$/);
      if (m && m[1] !== 'packages') catalog[m[1]] = m[2];
    }
  } catch {}
  return catalog;
}

export function collectPackageJsons(rootDir, hintTargetDir = null) {
  const seenDirs = new Set();
  const pkgs = [];
  const addPkgAt = (dir) => {
    const abs = path.resolve(dir);
    if (seenDirs.has(abs)) return;
    const p = readJsonSafe(path.join(abs, 'package.json'));
    if (p) { seenDirs.add(abs); pkgs.push({ dir: abs, pkg: p }); }
  };

  addPkgAt(rootDir);
  if (hintTargetDir) {
    let cur = path.resolve(hintTargetDir);
    if (fs.existsSync(cur) && fs.statSync(cur).isFile()) cur = path.dirname(cur);
    for (let i = 0; i < 8; i++) {
      addPkgAt(cur);
      if (cur === path.resolve(rootDir) || path.dirname(cur) === cur) break;
      cur = path.dirname(cur);
    }
  }

  // Recursive depth-4 package.json walk across arbitrary monorepo folder names (ui/, portal/, services/web/, etc.)
  const queue = [{ dir: path.resolve(rootDir), depth: 0 }];
  while (queue.length > 0 && pkgs.length < 40) {
    const { dir, depth } = queue.shift();
    if (depth > 0) addPkgAt(dir);
    if (depth >= 4) continue;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of ents) {
      if (!ent.isDirectory()) continue;
      const full = path.join(dir, ent.name);
      if (isIgnoredOrNestedWorktreeDir(ent.name, full, rootDir)) continue;
      queue.push({ dir: full, depth: depth + 1 });
    }
  }
  return pkgs;
}

export function collectAuditConfigFiles(rootDir) {
  const found = [];
  for (const relDir of ['.agents/skills', '.claude/skills', 'scripts', 'tools']) {
    const dir = path.join(rootDir, relDir);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    const stack = [dir];
    while (stack.length > 0 && found.length < 30) {
      const cur = stack.pop();
      try {
        for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, ent.name);
          if (ent.isDirectory() && !SETS.ignoreDirs.has(ent.name) && ent.name !== 'ux-interaction-guardrails') stack.push(full);
          else if (ent.isFile() && /\.(?:md|js|mjs|cjs|ts|json)$/i.test(ent.name) && /audit|lint|SKILL/i.test(full)) found.push(full);
        }
      } catch {}
    }
  }
  for (const cfg of ['eslint.config.js', 'eslint.config.mjs', '.eslintrc.json', '.eslintrc.js', 'biome.json']) {
    const p = path.join(rootDir, cfg);
    if (fs.existsSync(p)) found.push(p);
  }
  return found;
}

export function detectComplexityCaps(rootDir) {
  let softCap = null, hardCap = null;
  for (const file of collectAuditConfigFiles(rootDir)) {
    let txt = '';
    try { txt = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const warnHard = txt.match(/(\d{3,4})\s*(?:lines?)?\s*(?:warn|warning|soft)[^\n\r]{0,40}?(\d{3,4})\s*(?:lines?)?\s*(?:error|hard|max|fail)/i);
    if (warnHard) { softCap = Number(warnHard[1]); hardCap = Number(warnHard[2]); break; }
    const maxLines = txt.match(/max-lines["']?\s*[:,\[\s]+\s*(?:["'](?:warn|error)["']\s*,\s*)?(?:\{\s*max:\s*)?(\d{3,4})/);
    if (maxLines) { const val = Number(maxLines[1]); softCap = softCap || Math.round(val * 0.8); hardCap = hardCap || val; }
  }
  return { detectedFromConfig: Boolean(softCap || hardCap), componentLinesSoftCap: softCap || 400, componentLinesHardCap: hardCap || 700 };
}

export function hasLocalChromeBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return true;
  const fixedPaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ];
  if (fixedPaths.some((p) => fs.existsSync(p))) return true;
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'msedge'].some((c) => Boolean(findExecutableOnPath(c)));
}

export function detectBrowserHarness(absRoot, pkgs, pm, runPrefix) {
  let devCommand = null;
  const portSet = new Set();
  let playwrightConfigPath = null;

  for (const { dir, pkg } of pkgs) {
    const relDir = path.relative(absRoot, dir).replace(/\\/g, '/');
    for (const pwCfg of ['playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs']) {
      const fp = path.join(dir, pwCfg);
      if (fs.existsSync(fp)) {
        if (!playwrightConfigPath) playwrightConfigPath = path.relative(absRoot, fp).replace(/\\/g, '/');
        try {
          for (const m of fs.readFileSync(fp, 'utf8').matchAll(/(?:localhost:|127\.0\.0\.1:|port\s*:\s*)(\d{4,5})/g)) portSet.add(Number(m[1]));
        } catch {}
      }
    }
    for (const vCfg of ['vite.config.ts', 'vite.config.js', 'vite.config.mts', '.umirc.ts', 'next.config.js', 'next.config.mjs', 'webpack.config.js', '.env', '.env.development']) {
      const vp = path.join(dir, vCfg);
      if (fs.existsSync(vp)) {
        try {
          for (const m of fs.readFileSync(vp, 'utf8').matchAll(/(?:\bport\s*:\s*|(?:VITE_)?PORT\s*=\s*)(\d{4,5})/gi)) portSet.add(Number(m[1]));
        } catch {}
      }
    }
    if (pkg.scripts) {
      for (const sk of ['dev', 'start:dev', 'dev:web', 'serve', 'start']) {
        const cmdStr = pkg.scripts[sk];
        if (!cmdStr) continue;
        if (!devCommand) devCommand = formatWorkspaceScriptCommand(pm, relDir, sk);
        for (const pmMatch of String(cmdStr).matchAll(/(?:--port(?:=|\s+)|-p(?:=|\s+)|PORT=)(\d{4,5})/g)) portSet.add(Number(pmMatch[1]));
        if (/\bvite\b/.test(cmdStr)) portSet.add(5173);
        if (/\b(?:next|react-scripts|umi)\b/.test(cmdStr)) portSet.add(3000);
      }
    }
  }
  const detectedPorts = [...portSet].filter((p) => p >= 1024 && p <= 65535);
  const primaryPort = detectedPorts[0] || 5173;
  let customActor = null;
  for (const [relScan, kind] of [['.claude/agents', 'project-agent'], ['.agents/agents', 'project-agent'], ['.claude/skills', 'project-skill'], ['.agents/skills', 'project-skill']]) {
    const d = path.join(absRoot, relScan);
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory() || customActor) continue;
    try {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const stem = ent.name.replace(/\.md$/i, '');
        if (stem !== 'ux-interaction-guardrails' && /(?:web[-_]?test|browser[-_]?test|ui[-_]?test|e2e[-_]?test|playwright)/i.test(stem)) {
          customActor = { name: stem, kind, definitionPath: `${relScan}/${ent.name}` };
          break;
        }
      }
    } catch {}
  }
  const bcheckCmd = resolveCliCommand(absRoot, 'ux-browser-check.js');
  return {
    devCommand,
    detectedPort: primaryPort,
    detectedPorts: detectedPorts.length > 0 ? detectedPorts : [5173, 3000],
    baseUrlGuess: `http://localhost:${primaryPort}`,
    playwrightConfigPath,
    ...(customActor ? { customActor } : {}),
    standardSubagentCommand: `${bcheckCmd} --discover-url --shard-id b-shard-1 --routes / --smoke-forms`
  };
}

export function computeConfigFingerprint(rootDir, hintTargetDir = null) {
  const absRoot = path.resolve(rootDir);
  const candidates = new Set([
    'package.json', 'pnpm-workspace.yaml', 'tsconfig.json', 'eslint.config.js',
    'eslint.config.mjs', 'biome.json', 'tailwind.config.js', 'tailwind.config.ts',
    'docs/ux-guidelines.md', '.ux-guidelines.md'
  ]);
  for (const { dir } of collectPackageJsons(absRoot, hintTargetDir)) {
    candidates.add(path.relative(absRoot, path.join(dir, 'package.json')).replace(/\\/g, '/'));
  }
  const entries = [];
  for (const rel of [...candidates].sort()) {
    const full = path.join(absRoot, rel);
    try {
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        const st = fs.statSync(full);
        entries.push(`${rel}:${st.size}:${Math.floor(st.mtimeMs)}`);
      }
    } catch {}
  }
  return crypto.createHash('sha1').update(entries.join('|')).digest('hex').slice(0, 16);
}

