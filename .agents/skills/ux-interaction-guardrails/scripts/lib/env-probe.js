import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { CATALOG, SKILL_VERSION, CURRENT_SCHEMA_VERSION, SETS } from './catalog.js';
import {
  inspectBaselineGuidelines,
  syncBaselineHeaderVersionIfSafe,
  readJsonSafe,
  walkUiFiles
} from './fs-and-baseline.js';

function hasCmd(cmd) {
  try { execSync(`${cmd} --version`, { stdio: 'ignore', timeout: 1500 }); return true; } catch { return false; }
}

function detectPackageManager(rootDir) {
  if (fs.existsSync(path.join(rootDir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(rootDir, 'bun.lockb')) || fs.existsSync(path.join(rootDir, 'bun.lock'))) return 'bun';
  if (fs.existsSync(path.join(rootDir, 'yarn.lock'))) return 'yarn';
  return 'npm';
}

function collectPackageJsons(rootDir) {
  const pkgs = [];
  const rootPkg = readJsonSafe(path.join(rootDir, 'package.json'));
  if (rootPkg) pkgs.push({ dir: rootDir, pkg: rootPkg });
  for (const sub of ['apps', 'packages', 'frontend', 'client', 'web']) {
    const subDir = path.join(rootDir, sub);
    if (!fs.existsSync(subDir) || !fs.statSync(subDir).isDirectory()) continue;
    const directPkg = readJsonSafe(path.join(subDir, 'package.json'));
    if (directPkg) pkgs.push({ dir: subDir, pkg: directPkg });
    for (const child of fs.readdirSync(subDir, { withFileTypes: true })) {
      if (child.isDirectory()) {
        const cp = readJsonSafe(path.join(subDir, child.name, 'package.json'));
        if (cp) pkgs.push({ dir: path.join(subDir, child.name), pkg: cp });
      }
    }
  }
  return pkgs;
}

function collectAuditConfigFiles(rootDir) {
  const found = [];
  for (const relDir of ['.agents/skills', '.claude/skills', 'scripts', 'tools']) {
    const dir = path.join(rootDir, relDir);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    const stack = [dir];
    while (stack.length > 0 && found.length < 40) {
      const cur = stack.pop();
      try {
        for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, ent.name);
          if (ent.isDirectory() && !SETS.ignoreDirs.has(ent.name) && ent.name !== 'ux-interaction-guardrails') {
            if (/audit|lint|quality|check/i.test(ent.name) || cur !== dir) stack.push(full);
          } else if (ent.isFile() && /\.(?:md|js|mjs|cjs|ts|py|json)$/i.test(ent.name) && /audit|lint|SKILL/i.test(full)) {
            found.push(full);
          }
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

function detectComplexityCaps(rootDir) {
  let softCap = null;
  let hardCap = null;
  for (const file of collectAuditConfigFiles(rootDir)) {
    let txt = '';
    try { txt = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const warnHard = txt.match(/(\d{3,4})\s*(?:lines?)?\s*(?:warn|warning|soft)[^\n\r]{0,40}?(\d{3,4})\s*(?:lines?)?\s*(?:error|hard|max|fail)/i);
    if (warnHard) {
      softCap = Number(warnHard[1]);
      hardCap = Number(warnHard[2]);
      break;
    }
    const maxLines = txt.match(/max-lines["']?\s*[:,\[\s]+\s*(?:["'](?:warn|error)["']\s*,\s*)?(?:\{\s*max:\s*)?(\d{3,4})/);
    if (maxLines) {
      const val = Number(maxLines[1]);
      softCap = softCap || Math.round(val * 0.8);
      hardCap = hardCap || val;
    }
  }
  return {
    detectedFromConfig: Boolean(softCap || hardCap),
    componentLinesSoftCap: softCap || 400,
    componentLinesHardCap: hardCap || 700
  };
}

function hasLocalChromeBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return true;
  const fixedPaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ];
  if (fixedPaths.some((p) => fs.existsSync(p))) return true;
  for (const cmd of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'msedge']) {
    try {
      if (execSync(`command -v ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 1000 }).trim()) return true;
    } catch {}
  }
  return false;
}

export function computeConfigFingerprint(rootDir) {
  const absRoot = path.resolve(rootDir);
  const candidates = new Set([
    'package.json', 'tsconfig.json', 'eslint.config.js', 'eslint.config.mjs',
    '.eslintrc.json', '.eslintrc.js', 'biome.json', 'tailwind.config.js',
    'tailwind.config.ts', 'docs/ux-guidelines.md', '.ux-guidelines.md'
  ]);
  for (const sub of ['apps', 'packages', 'frontend', 'client', 'web']) {
    const sd = path.join(absRoot, sub);
    if (!fs.existsSync(sd) || !fs.statSync(sd).isDirectory()) continue;
    candidates.add(`${sub}/package.json`);
    try {
      for (const ch of fs.readdirSync(sd, { withFileTypes: true })) {
        if (ch.isDirectory()) candidates.add(`${sub}/${ch.name}/package.json`);
      }
    } catch {}
  }
  for (const f of collectAuditConfigFiles(absRoot)) {
    candidates.add(path.relative(absRoot, f).replace(/\\/g, '/'));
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

export function probeEnvironment(rootDir, existingOverrides = null) {
  const absRoot = path.resolve(rootDir);
  const runtimes = { node: hasCmd('node'), bun: hasCmd('bun'), rg: hasCmd('rg') };
  const pm = detectPackageManager(absRoot);
  const runPrefix = pm === 'npm' ? 'npm run' : pm;
  const pkgs = collectPackageJsons(absRoot);
  const allDeps = new Set();
  const depVersions = {};
  const qualityGates = [];
  const gateKeys = ['verify', 'code-audit', 'audit:code', 'lint', 'typecheck', 'type-check', 'check'];
  let hasBrowserE2E = false;

  for (const { dir, pkg } of pkgs) {
    for (const sec of ['dependencies', 'devDependencies', 'peerDependencies']) {
      if (!pkg[sec]) continue;
      for (const [d, ver] of Object.entries(pkg[sec])) {
        allDeps.add(d);
        if (!depVersions[d] && typeof ver === 'string') depVersions[d] = ver;
        if (/playwright|cypress|puppeteer|webdriverio/i.test(d)) hasBrowserE2E = true;
      }
    }
    if (pkg.scripts) {
      const relDir = path.relative(absRoot, dir);
      for (const gk of gateKeys) {
        if (pkg.scripts[gk]) {
          const cmd = relDir ? `${pm} --prefix ${relDir} run ${gk}` : `${runPrefix} ${gk}`;
          if (!qualityGates.includes(cmd)) qualityGates.push(cmd);
        }
      }
      if (Object.keys(pkg.scripts).some((k) => /e2e|playwright|cypress/i.test(k))) hasBrowserE2E = true;
    }
  }

  let framework = 'vanilla';
  if (allDeps.has('react') || allDeps.has('next')) framework = 'react';
  else if (allDeps.has('vue') || allDeps.has('nuxt')) framework = 'vue';
  else if (allDeps.has('svelte')) framework = 'svelte';

  const uiLibraries = [];
  if (allDeps.has('tailwindcss') || fs.existsSync(path.join(absRoot, 'tailwind.config.js')) || fs.existsSync(path.join(absRoot, 'tailwind.config.ts'))) uiLibraries.push('tailwindcss');
  for (const lib of ['antd', 'ant-design-vue', 'element-plus', 'naive-ui']) {
    if (allDeps.has(lib)) uiLibraries.push(lib);
  }
  if ([...allDeps].some((d) => d.startsWith('@radix-ui/'))) uiLibraries.push('radix-ui');
  if (allDeps.has('@mui/material')) uiLibraries.push('mui');

  const candidateRoots = [];
  for (const { dir } of pkgs) {
    const srcDir = path.join(dir, 'src');
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) candidateRoots.push(path.relative(absRoot, srcDir) || 'src');
  }
  if (candidateRoots.length === 0) {
    for (const fb of ['src', 'app', 'pages', 'components']) {
      if (fs.existsSync(path.join(absRoot, fb))) candidateRoots.push(fb);
    }
  }
  const sourceRoots = [...new Set(candidateRoots)];
  const sampleFiles = [];
  for (const sr of (sourceRoots.length ? sourceRoots : ['.'])) sampleFiles.push(...walkUiFiles(path.join(absRoot, sr), 350));

  let darkHits = 0;
  let lightHits = 0;
  let dualHits = 0;
  let routeLikeCount = 0;
  let hasSharedModalComponent = uiLibraries.some((u) => ['antd', 'ant-design-vue', 'radix-ui', 'mui', 'element-plus', 'naive-ui'].includes(u));

  for (const f of sampleFiles) {
    const rel = path.relative(absRoot, f).replace(/\\/g, '/');
    if (/(?:^|\/)(?:pages|routes|views|app)\//.test(rel) && !/components\//.test(rel)) routeLikeCount += 1;
    if (/(?:^|\/)(?:components|ui|common|shared)\//.test(rel) && /(?:BaseModal|AppModal|SharedModal|Dialog|Confirm.*Modal)\./i.test(path.basename(f))) hasSharedModalComponent = true;
    const content = fs.readFileSync(f, 'utf8');
    darkHits += (content.match(/\bbg-(?:slate|zinc|neutral|gray|stone)-(?:800|900|950)\b|darkAlgorithm|color-scheme:\s*dark/g) || []).length;
    lightHits += (content.match(/\bbg-(?:white|(?:slate|zinc|neutral|gray|stone)-50)\b/g) || []).length;
    dualHits += (content.match(/\bdark:bg-/g) || []).length;
  }

  let themePolarity = 'light';
  if (dualHits >= 5) themePolarity = 'dual';
  else if (darkHits > lightHits * 1.2 && darkHits >= 1) themePolarity = 'dark';

  const tokenRules = themePolarity === 'dark'
    ? {
        lowContrastTextRegex: '\\btext-(?:slate|gray|zinc|neutral)-(?:500|600)\\b',
        recommendedTertiaryText: 'text-slate-400 (or >=4.5:1 light gray on dark surface)',
        lowContrastControlBorderRegex: '\\bborder-(?:slate|gray|zinc|neutral)-(?:700|800|900)\\b',
        recommendedControlBorder: 'border-slate-500 / border-slate-600 (>=3:1 against dark surface)',
        recommendedSecondaryDanger: 'bg-rose-500/10 text-rose-300 border border-rose-500/30 hover:bg-rose-500/20 (or project destructive token)'
      }
    : {
        lowContrastTextRegex: '\\btext-(?:slate|gray|zinc|neutral)-(?:300|400)\\b',
        recommendedTertiaryText: 'text-slate-500 / text-slate-600 (>=4.5:1 against light surface)',
        lowContrastControlBorderRegex: '\\bborder-(?:slate|gray|zinc|neutral)-(?:100|200)\\b',
        recommendedControlBorder: 'border-slate-300 / border-slate-400 (>=3:1 against light surface)',
        recommendedSecondaryDanger: 'text-red-600 hover:bg-red-50 (or project destructive token)'
      };

  const caps = detectComplexityCaps(absRoot);
  const estViews = routeLikeCount || sampleFiles.length;
  const baselineInfo = inspectBaselineGuidelines(absRoot);
  const disabledSet = new Set(existingOverrides?.disabledRules || []);
  if (baselineInfo.desktopOnly) disabledSet.add('MOBILE_SUB_16PX_INPUT');

  const majorVersions = {};
  for (const k of CATALOG.trackedTechPackages) {
    const vm = depVersions[k] ? String(depVersions[k]).match(/(\d+)/) : null;
    if (vm) majorVersions[k] = Number(vm[1]);
  }
  let routerKind = 'none';
  if (allDeps.has('next')) routerKind = 'next-router';
  else if (allDeps.has('@tanstack/react-router')) routerKind = 'tanstack-router';
  else if (allDeps.has('react-router-dom') || allDeps.has('react-router')) routerKind = 'react-router';
  else if (allDeps.has('vue-router') || allDeps.has('nuxt')) routerKind = 'vue-router';

  const stateCandidates = ['@reduxjs/toolkit', '@tanstack/react-query', 'jotai', 'nuqs', 'pinia', 'redux', 'swr', 'zustand'];
  const stateAndDataLibs = stateCandidates.filter((s) => allDeps.has(s));
  const usesCssVariableTokens = sampleFiles.slice(0, 40).some((f) => {
    try { return /\b(?:bg-destructive|text-muted-foreground|border-input)\b|var\(--destructive\)/.test(fs.readFileSync(f, 'utf8')); } catch { return false; }
  });

  const hasNativeCdp = hasLocalChromeBinary();
  const browserDriver = hasBrowserE2E ? 'playwright-or-puppeteer' : (hasNativeCdp ? 'native-chrome-cdp' : 'none');

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    skillVersion: SKILL_VERSION,
    configFingerprint: computeConfigFingerprint(absRoot),
    recordedAt: new Date().toISOString(),
    runtimes,
    packageManager: pm,
    preferredScannerRuntime: 'node',
    preferredScannerScript: 'scripts/ux-scan.js',
    batchPatchRunner: 'node',
    hasBrowserE2E: Boolean(hasBrowserE2E || hasNativeCdp),
    browserDriver,
    browserVerificationPolicy: 'skip-by-default',
    framework,
    uiLibraries,
    techStack: { majorVersions, router: routerKind, stateAndDataLibs, usesCssVariableTokens },
    hasSharedModalComponent,
    sourceRoots: sourceRoots.length ? sourceRoots : ['.'],
    estimatedRouteViewCount: estViews,
    navigationChromeMode: estViews <= 4 ? 'zero-chrome-compact' : 'multi-module',
    desktopOnlyTouchExempt: baselineInfo.desktopOnly,
    themePolarity,
    tokenRules,
    qualityGates,
    capsDetectedFromConfig: caps.detectedFromConfig,
    componentLinesSoftCap: caps.componentLinesSoftCap,
    componentLinesHardCap: caps.componentLinesHardCap,
    shardMaxFiles: 5,
    ruleOverrides: {
      ...(existingOverrides || {}),
      disabledRules: [...disabledSet],
      scopedIgnores: Array.isArray(existingOverrides?.scopedIgnores) ? existingOverrides.scopedIgnores : []
    },
    projectConventions: []
  };
}

export function loadOrMigrateProfile(cfgPath, rootDir, options = {}) {
  const allowWrite = Boolean(options.allowWrite);
  if (allowWrite) syncBaselineHeaderVersionIfSafe(rootDir);
  if (!fs.existsSync(cfgPath)) return probeEnvironment(rootDir);
  const existing = readJsonSafe(cfgPath);
  if (!existing) return probeEnvironment(rootDir);

  const baselineInfo = inspectBaselineGuidelines(rootDir);
  const disabledNow = new Set(existing?.ruleOverrides?.disabledRules || []);
  const needsDesktopSync = baselineInfo.desktopOnly && !disabledNow.has('MOBILE_SUB_16PX_INPUT');
  const configChanged = Boolean(existing.configFingerprint !== computeConfigFingerprint(rootDir));
  const needsSchemaUpgrade =
    (existing.schemaVersion || 1) < CURRENT_SCHEMA_VERSION ||
    existing.skillVersion !== SKILL_VERSION ||
    existing.preferredScannerScript !== 'scripts/ux-scan.js';

  if (needsSchemaUpgrade || needsDesktopSync || configChanged) {
    const refreshed = probeEnvironment(rootDir, existing.ruleOverrides || null);
    if (existing.shardMaxFiles) refreshed.shardMaxFiles = existing.shardMaxFiles;
    if (existing.browserVerificationPolicy) refreshed.browserVerificationPolicy = existing.browserVerificationPolicy;
    if (Array.isArray(existing.projectConventions) && existing.projectConventions.length > 0) {
      refreshed.projectConventions = existing.projectConventions;
    }
    if (!refreshed.capsDetectedFromConfig) {
      if (existing.componentLinesSoftCap && refreshed.componentLinesSoftCap === 400) refreshed.componentLinesSoftCap = existing.componentLinesSoftCap;
      if (existing.componentLinesHardCap && refreshed.componentLinesHardCap === 700) refreshed.componentLinesHardCap = existing.componentLinesHardCap;
    }
    if (allowWrite) {
      try {
        fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
        fs.writeFileSync(cfgPath, JSON.stringify(refreshed, null, 2) + '\n', 'utf8');
      } catch {}
    }
    return refreshed;
  }
  return existing;
}
