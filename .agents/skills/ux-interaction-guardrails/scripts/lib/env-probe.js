import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, SKILL_VERSION, CURRENT_SCHEMA_VERSION, SETS } from './catalog.js';
import { readJsonSafe, walkUiFiles, findExecutableOnPath, inspectBaselineGuidelines } from './fs-and-baseline.js';
import { inspectSharedWriteDescriptors, resolveSafeWorkspaceQualityGate } from './shared-write-mergers.js';
import { inferProjectRolePreset } from './semantic-anchors-and-idioms.js';

function hasCmd(cmd) {
  return Boolean(findExecutableOnPath(cmd));
}

import {
  formatWorkspaceScriptCommand, formatWorkspaceTscCommand, detectPackageManager, parsePnpmWorkspaceCatalog,
  collectPackageJsons, detectComplexityCaps, hasLocalChromeBinary, detectBrowserHarness, computeConfigFingerprint
} from './repo-discovery.js';

export { computeConfigFingerprint };

export function probeEnvironment(rootDir, existingOverrides = null, hintTargetDir = null) {
  const absRoot = path.resolve(rootDir);
  const runtimes = { node: hasCmd('node'), bun: hasCmd('bun'), rg: hasCmd('rg') };
  const pm = detectPackageManager(absRoot);
  const runPrefix = pm === 'npm' ? 'npm run' : pm;
  const wsCatalog = parsePnpmWorkspaceCatalog(absRoot);
  const pkgs = collectPackageJsons(absRoot, hintTargetDir);
  const allDeps = new Set(Object.keys(wsCatalog));
  const depVersions = { ...wsCatalog };
  const qualityGates = [];
  const gateKeys = ['verify', 'code-audit', 'audit:code', 'lint', 'lint:check', 'lint:ci', 'typecheck', 'type-check', 'check:types', 'check'];
  let hasBrowserE2E = false;
  for (const { dir, pkg } of pkgs) {
    for (const sec of ['dependencies', 'devDependencies', 'peerDependencies']) {
      if (!pkg[sec]) continue;
      for (const [d, ver] of Object.entries(pkg[sec])) {
        allDeps.add(d);
        if (typeof ver === 'string' && /\d/.test(ver) && !depVersions[d]) depVersions[d] = ver;
        if (/playwright|cypress|puppeteer|webdriverio/i.test(d)) hasBrowserE2E = true;
      }
    }
    if (pkg.scripts) {
      const relDir = path.relative(absRoot, dir).replace(/\\/g, '/');
      for (const gk of gateKeys) {
        if (pkg.scripts[gk]) {
          const safeGate = resolveSafeWorkspaceQualityGate(pm, relDir, gk, pkg.scripts);
          if (safeGate?.cmd && !qualityGates.includes(safeGate.cmd)) qualityGates.push(safeGate.cmd);
        }
      }
      if (Object.keys(pkg.scripts).some((k) => /e2e|playwright|cypress/i.test(k))) hasBrowserE2E = true;
    }
    const relDir = path.relative(absRoot, dir).replace(/\\/g, '/');
    const hasEslintCfg = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.ts', '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.json'].some((c) => fs.existsSync(path.join(dir, c)));
    const hasLocalEslint = fs.existsSync(path.join(dir, 'node_modules', '.bin', 'eslint')) || fs.existsSync(path.join(absRoot, 'node_modules', '.bin', 'eslint'));
    const hasLintGateForDir = qualityGates.some((g) => /\b(?:lint|eslint|biome)\b/.test(g) && (!relDir || g.includes(relDir)));
    if (!hasLintGateForDir && hasEslintCfg && hasLocalEslint && !relDir) qualityGates.push('npx --no-install eslint .');
    const hasBiomeCfg = ['biome.json', 'biome.jsonc'].some((c) => fs.existsSync(path.join(dir, c)));
    const hasLocalBiome = fs.existsSync(path.join(dir, 'node_modules', '.bin', 'biome')) || fs.existsSync(path.join(absRoot, 'node_modules', '.bin', 'biome'));
    if (!hasLintGateForDir && hasBiomeCfg && hasLocalBiome && !relDir) qualityGates.push('npx --no-install biome check .');
    const hasTsConfigHere = fs.existsSync(path.join(dir, 'tsconfig.json'));
    const hasTscGateForDir = qualityGates.some((g) => /\b(?:typecheck|type-check|tsc)\b/.test(g) && (!relDir || g.includes(relDir)));
    if (hasTsConfigHere && !hasTscGateForDir) {
      const tscCmd = formatWorkspaceTscCommand(pm, relDir);
      if (!qualityGates.includes(tscCmd)) qualityGates.push(tscCmd);
    }
  }
  if (fs.existsSync(path.join(absRoot, 'tsconfig.json')) && !qualityGates.some((g) => /\b(?:typecheck|type-check|tsc)\b/.test(g))) {
    qualityGates.push(formatWorkspaceTscCommand(pm, ''));
  }
  const candidateRoots = [];
  for (const { dir } of pkgs) {
    const srcDir = path.join(dir, 'src');
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
      candidateRoots.push((path.relative(absRoot, srcDir) || 'src').replace(/\\/g, '/'));
    }
  }
  if (candidateRoots.length === 0) {
    for (const fb of ['src', 'app', 'pages', 'components']) {
      if (fs.existsSync(path.join(absRoot, fb))) candidateRoots.push(fb);
    }
  }
  const sourceRoots = [...new Set(candidateRoots)];
  const sampleFiles = [];
  for (const sr of (sourceRoots.length ? sourceRoots : ['.'])) sampleFiles.push(...walkUiFiles(path.join(absRoot, sr), 350));
  if (sampleFiles.length === 0) sampleFiles.push(...walkUiFiles(absRoot, 350));

  // [#2] Source-Import & File-Extension Fallback Probing (guarantees 100% detection even with workspace catalogs or wrapper packages!)
  let tailwindUtilityFileHits = 0;
  let antdCssInJsHits = 0;
  let cssModuleOrStyledHits = 0;
  let darkHits = 0, lightHits = 0, dualHits = 0, dualFileHits = 0, routeLikeCount = 0, i18nFileHits = 0;
  let hasSharedModalFile = false;

  for (const f of sampleFiles) {
    const rel = path.relative(absRoot, f).replace(/\\/g, '/');
    if (/\.[jt]sx$/i.test(f)) allDeps.add('react');
    else if (/\.vue$/i.test(f)) allDeps.add('vue');
    else if (/\.svelte$/i.test(f)) allDeps.add('svelte');
    if (/(?:^|\/)(?:pages|routes|views|app)\//.test(rel) && !/components\//.test(rel)) routeLikeCount += 1;
    if (/(?:^|\/)(?:components|ui|common|shared)\//.test(rel) && /(?:BaseModal|AppModal|SharedModal|ModalShell|Dialog|Confirm.*Modal)\./i.test(path.basename(f))) hasSharedModalFile = true;

    const content = fs.readFileSync(f, 'utf8');
    if (/from\s+["']react(?:\/|-dom)?["']/.test(content)) allDeps.add('react');
    if (/from\s+["'](?:antd|@ant-design\/icons|antd-style)["']/.test(content)) allDeps.add('antd');
    if (/from\s+["']react-router(?:-dom)?["']/.test(content)) allDeps.add('react-router-dom');
    if (/from\s+["']@tanstack\/react-router["']/.test(content)) allDeps.add('@tanstack/react-router');
    if (/from\s+["']@tanstack\/react-query["']/.test(content)) allDeps.add('@tanstack/react-query');
    if (/from\s+["']ag-grid-(?:react|community|enterprise)["']/.test(content)) allDeps.add('ag-grid-react');
    if (/from\s+["'](?:@xyflow\/react|reactflow)["']/.test(content)) allDeps.add('@xyflow/react');
    if (/from\s+["']zustand["']/.test(content)) allDeps.add('zustand');
    if (/from\s+["']ant-design-vue["']/.test(content)) allDeps.add('ant-design-vue');
    if (/from\s+["']vue-router["']/.test(content)) allDeps.add('vue-router');

    if (/\b(?:bg|text|border)-(?:slate|gray|zinc|neutral|indigo|blue|emerald|rose)-\d{2,3}\b/.test(content)) tailwindUtilityFileHits += 1;
    if (/\b(?:useToken|createStyles|ConfigProvider|theme\.useToken)\b/.test(content)) antdCssInJsHits += 1;
    if (/\.module\.(?:css|less|scss)|styled-components|@emotion\//.test(content)) cssModuleOrStyledHits += 1;

    darkHits += (content.match(/\bbg-(?:slate|zinc|neutral|gray|stone)-(?:800|900|950)\b|darkAlgorithm|color-scheme:\s*dark/g) || []).length;
    lightHits += (content.match(/\bbg-(?:white|(?:slate|zinc|neutral|gray|stone)-50)\b|defaultAlgorithm/g) || []).length;
    const fDual = (content.match(/\bdark:(?:bg|text|border)-|\b(?:isDark(?:Mode|Theme)?|darkMode)\s*\?|(?:theme|colorMode)\s*===\s*["']dark["']/g) || []).length;
    if (fDual > 0) { dualHits += fDual; dualFileHits += 1; }
    if (/\b(?:useTranslation|useTranslations|useI18n|react-i18next|next-intl|vue-i18n|\$t\s*\()\b/.test(content)) i18nFileHits += 1;
  }

  let framework = 'vanilla';
  if (allDeps.has('react') || allDeps.has('next')) framework = 'react';
  else if (allDeps.has('vue') || allDeps.has('nuxt')) framework = 'vue';
  else if (allDeps.has('svelte')) framework = 'svelte';

  const hasTwConfig = pkgs.some(({ dir }) => ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.mjs'].some((c) => fs.existsSync(path.join(dir, c))));
  const uiLibraries = [];
  if (allDeps.has('tailwindcss') || hasTwConfig || tailwindUtilityFileHits >= 2) uiLibraries.push('tailwindcss');
  for (const lib of ['antd', 'ant-design-vue', 'element-plus', 'naive-ui', 'ag-grid-react', '@xyflow/react']) {
    if (allDeps.has(lib)) uiLibraries.push(lib);
  }
  if ([...allDeps].some((d) => d.startsWith('@radix-ui/'))) uiLibraries.push('radix-ui');
  if (allDeps.has('@mui/material')) uiLibraries.push('mui');

  const hasTailwind = uiLibraries.includes('tailwindcss');
  let uiStylingSystem = 'vanilla-css';
  if (hasTailwind && (antdCssInJsHits > 0 || uiLibraries.includes('antd'))) uiStylingSystem = 'hybrid-tailwind-antd';
  else if (hasTailwind) uiStylingSystem = 'tailwind';
  else if (uiLibraries.includes('antd') || antdCssInJsHits > 0) uiStylingSystem = 'antd-css-in-js';
  else if (cssModuleOrStyledHits > 0) uiStylingSystem = 'css-modules-or-styled';

  let themePolarity = 'light';
  if (dualHits >= 5 && dualFileHits >= 2 && (dualFileHits / Math.max(1, sampleFiles.length)) >= 0.35) themePolarity = 'dual';
  else if (darkHits > lightHits * 1.2 && darkHits >= 1) themePolarity = 'dark';
  const baselineInfo = inspectBaselineGuidelines(absRoot);
  if (baselineInfo.declaredPolarity) themePolarity = baselineInfo.declaredPolarity;

  const tokenRules = !hasTailwind && uiStylingSystem === 'antd-css-in-js'
    ? {
        stylingEngine: 'antd-css-in-js',
        recommendedPrimaryAndBodyText: 'token.colorText (~88% alpha, 13.8:1 in Light & Dark)',
        recommendedTertiaryText: 'token.colorTextSecondary (~65% alpha, >=5.7:1 in Light & Dark; NEVER colorTextTertiary ~3.35:1 or colorTextQuaternary on prose)',
        recommendedControlBorder: 'token.colorBorder / <Button type="default"> (>=3:1 in DOM)',
        recommendedSecondaryDanger: '<Button danger> or <Typography.Text type="danger">'
      }
    : (themePolarity === 'dark'
      ? {
          stylingEngine: uiStylingSystem,
          recommendedPrimaryAndBodyText: 'text-slate-100 / text-slate-200 (>=13.5:1 on bg-slate-900)',
          recommendedTertiaryText: 'text-slate-300 / text-slate-400 (>=6.9:1 on bg-slate-900)',
          recommendedControlBorder: 'border-slate-500 / border-slate-600 (>=2.35-3.8:1 against dark surface)',
          recommendedSecondaryButton: 'bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500',
          recommendedSecondaryDanger: 'bg-rose-500/20 text-rose-200 border border-rose-400/45 hover:bg-rose-500/30'
        }
      : (themePolarity === 'dual'
        ? {
            stylingEngine: uiStylingSystem,
            recommendedPrimaryAndBodyText: 'text-slate-900 dark:text-slate-100 (primary 15.4:1) / text-slate-700 dark:text-slate-300 (secondary 10.0:1)',
            recommendedTertiaryText: 'text-slate-600 dark:text-slate-400 (>=6.4:1 Daytime & >=6.9:1 Dark -- NEVER middle-gray text-slate-400/500 alone!)',
            recommendedControlBorder: 'border-slate-400 dark:border-slate-600 (inputs >=2.59-3.0:1; NEVER border-slate-200/300 on Daytime inputs)',
            recommendedSecondaryButton: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-600',
            recommendedSemanticBadge: 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-400/30',
            recommendedSecondaryDanger: 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-400/45'
          }
        : {
            stylingEngine: uiStylingSystem,
            recommendedPrimaryAndBodyText: 'text-slate-900 (15.4:1) / text-slate-700 (secondary 10.0:1)',
            recommendedTertiaryText: 'text-slate-600 (>=6.4:1 even on bg-slate-50/100 cards; avoid washed-out text-slate-400/500 on prose)',
            recommendedControlBorder: 'border-slate-400 (2.59:1) or border-slate-500 (4.76:1, WCAG 1.4.11 >=3:1) on bg-white inputs (NEVER border-slate-100/200/300)',
            recommendedSecondaryButton: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs (or bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300)',
            recommendedSemanticBadge: 'bg-indigo-50 text-indigo-700 border border-indigo-200 (deep -700/-800 text on -50/-100 tint)',
            recommendedSecondaryDanger: 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 (or solid bg-red-600 text-white)'
          }));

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
  const usesCssVariableTokens = antdCssInJsHits > 0 || sampleFiles.slice(0, 40).some((f) => {
    try { return /\b(?:bg-destructive|text-muted-foreground|border-input)\b|var\(--/.test(fs.readFileSync(f, 'utf8')); } catch { return false; }
  });

  const caps = detectComplexityCaps(absRoot);
  const disabledSet = new Set(existingOverrides?.disabledRules || []);
  if (baselineInfo.desktopOnly) disabledSet.add('MOBILE_SUB_16PX_INPUT');
  const hasNativeCdp = hasLocalChromeBinary();
  const browserDriver = hasBrowserE2E ? 'playwright-or-puppeteer' : (hasNativeCdp ? 'native-chrome-cdp' : 'none');
  const hasSharedModalComponent = hasSharedModalFile || uiLibraries.some((u) => ['antd', 'ant-design-vue', 'radix-ui', 'mui', 'element-plus', 'naive-ui'].includes(u));

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    skillVersion: SKILL_VERSION,
    configFingerprint: computeConfigFingerprint(absRoot, hintTargetDir),
    recordedAt: new Date().toISOString(),
    runtimes,
    packageManager: pm,
    preferredScannerRuntime: 'node',
    preferredScannerScript: 'scripts/ux-scan.js',
    batchPatchRunner: 'node',
    hasBrowserE2E: Boolean(hasBrowserE2E || hasNativeCdp),
    browserDriver,
    browserVerificationPolicy: 'skip-by-default',
    browserHarness: detectBrowserHarness(absRoot, pkgs, pm, runPrefix),
    workflowPreferences: { defaultExecutionMode: null, scanStrategy: 'ledger-incremental', browserVerificationPolicy: 'skip-by-default' },
    framework,
    uiLibraries,
    techStack: { majorVersions, router: routerKind, stateAndDataLibs, uiStylingSystem, usesCssVariableTokens },
    hasSharedModalComponent,
    sourceRoots: sourceRoots.length ? sourceRoots : ['.'],
    estimatedRouteViewCount: routeLikeCount || sampleFiles.length,
    navigationChromeMode: (routeLikeCount || sampleFiles.length) <= 4 ? 'zero-chrome-compact' : 'multi-module',
    desktopOnlyTouchExempt: baselineInfo.desktopOnly,
    rolePreset: inferProjectRolePreset(sampleFiles),
    themePolarity,
    tokenRules,
    sharedWriteDescriptors: inspectSharedWriteDescriptors(absRoot, sourceRoots.length ? sourceRoots : ['.']),
    estimatedSourceFileCount: sampleFiles.length,
    qualityGateTimeoutMs: Math.min(240000, Math.max(45000, 30000 + sampleFiles.length * 350)),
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
    conventionsConfig: { enforceI18n: Boolean(sampleFiles.length >= 2 && (i18nFileHits / sampleFiles.length) >= 0.4), enforceDualThemeTokens: Boolean(themePolarity === 'dual' && hasTailwind) },
    customRules: [],
    projectConventions: []
  };
}
