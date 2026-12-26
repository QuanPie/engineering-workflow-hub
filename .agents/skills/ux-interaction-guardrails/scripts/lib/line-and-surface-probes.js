import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HINTS } from './catalog.js';
import { isStatelessFilterOrSearchForm } from './semantic-anchors-and-idioms.js';
import { hexToRgb, compositeRgba, contrastRatio } from './color-contrast.js';
import { parseInlineHexThemeTargets } from './region-and-custom-rules.js';

function stripStringsAndLineComment(line) {
  return line
    .replace(/\/\/.*$/, '')
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
}

export function runLineAndSurfaceProbes(ctx) {
  const {
    content, lines, relPath, baseName, profile, polarity,
    fileHasResizeObserver, fileHasUrlSync, fileHasExitGuard, fileMentionsError,
    isFrameworkWidgetSurface,
    firstFormTagLine, editableFormControlCount,
    nonLoopPrimaryCtas, jargonTriggerLines, entityCandidates,
    structuralSignals, pushHit
  } = ctx;

  let setFieldsLine = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lno = i + 1;
    const codeOnly = stripStringsAndLineComment(line);
    if (setFieldsLine === null && /\bsetFieldsValue\s*\(/.test(codeOnly)) setFieldsLine = lno;

    if (/(?:^|[^.\w$])(?:(?:window|globalThis|self)\s*\.\s*)?(?:confirm|alert|prompt)\s*\(/.test(codeOnly) &&
        !/\b(?:function|async)\s+(?:confirm|alert|prompt)\s*\(/.test(codeOnly)) {
      pushHit({ startLine: lno, endLine: lno, stage: 1, severity: 'high', batchable: false, rule: 'BLOCKING_NATIVE_DIALOG', snippet: line.trim().slice(0, 115), fixHint: HINTS.BLOCKING_NATIVE_DIALOG });
    }
    if (/\bsetInterval\s*\(/.test(codeOnly)) {
      const pollWin = lines.slice(i, Math.min(lines.length, i + 7)).join('\n');
      if (/\b(?:fetch|axios|refetch|invalidateQueries)\b/.test(pollWin) && /,\s*([1-9]\d{1,2}|1\d{3})\s*\)/.test(pollWin)) {
        pushHit({ startLine: lno, endLine: Math.min(lines.length, lno + 5), stage: 1, severity: 'medium', batchable: false, rule: 'AGGRESSIVE_POLLING_INTERVAL', snippet: line.trim().slice(0, 115), fixHint: HINTS.AGGRESSIVE_POLLING_INTERVAL });
      }
    }
    // [#3, #5 & #6] Non-Tailwind / AntD v5 Token & Inline-Style R6 Checks (Icon 3.0:1 vs Text 4.5:1 + AntD token semantics)
    if (!isFrameworkWidgetSurface && (/fontSize\s*:\s*(?:["']?(?:[89]|1[01])(?:px)?["']?)(?=[,\s}])/.test(line) || /\btoken\.fontSizeSM\s*-\s*[1-9]/.test(codeOnly))) {
      pushHit({
        startLine: lno, endLine: lno, stage: 2, severity: 'medium', batchable: true,
        rule: 'SUB_12PX_READABLE', snippet: line.trim().slice(0, 115),
        fixHint: 'CSS-in-JS / inline fontSize <12px (or token.fontSizeSM - N) harms legibility; raise to >=12px (token.fontSizeSM / token.fontSize).'
      });
    }
    const ctx2 = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 2)).join(' ');
    const isIconOrLargeCtx = /\b(?:Icon|Outlined|Filled|TwoTone|anticon|svg)\b|fontSize\s*:\s*(?:["']?(?:1[89]|[2-9]\d))/.test(ctx2);
    if (!isFrameworkWidgetSurface && /\bcolor\s*:\s*token\.colorText(?:Quaternary|Disabled|Tertiary)\b/.test(codeOnly) && !/\bdisabled\b|\bwatermark\b|\bplaceholder\b/i.test(line)) {
      const isTert = /colorTextTertiary/.test(codeOnly);
      if (!isTert || !isIconOrLargeCtx) {
        pushHit({
          startLine: lno, endLine: lno, stage: 2, severity: 'medium', batchable: true,
          rule: 'THEME_LOW_CONTRAST_TEXT', snippet: line.trim().slice(0, 115),
          fixHint: isTert
            ? 'AntD token.colorTextTertiary is rgba(0,0,0,0.45) (~3.35:1 on Daytime white), failing WCAG 4.5:1 on prose; use token.colorTextSecondary (>=5.7:1) or token.colorText (reserve colorTextTertiary for >=3:1 icons).'
            : 'AntD token.colorTextQuaternary (~1.8:1) / colorTextDisabled fails WCAG 4.5:1 on live text; use token.colorTextSecondary (>=5.7:1) or token.colorText.'
        });
      }
    }
    if (!isFrameworkWidgetSurface && /\bbackground(?:Color)?\s*:\s*token\.colorFill(?:Quaternary|Tertiary)\b/.test(codeOnly) && /\b(?:cursor\s*:\s*["']pointer["']|onClick|button|btn)\b/i.test(lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 3)).join(' ')) && !/colorBorder/.test(lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 3)).join(' '))) {
      pushHit({
        startLine: lno, endLine: lno, stage: 2, severity: 'high', batchable: false,
        rule: 'SURFACE_CAMOUFLAGE_CONTROL', snippet: line.trim().slice(0, 115),
        fixHint: 'Clickable CSS-in-JS surface uses faint token.colorFillQuaternary/Tertiary (~1.05-1.12:1) without token.colorBorder; use token.colorFillSecondary or add 1px token.colorBorder.'
      });
    }
    if (!isFrameworkWidgetSurface && /\bcolor\s*:/.test(line)) {
      const minRatio = isIconOrLargeCtx ? 3.0 : 4.5;
      const parseLitRgba = (lit) => {
        if (!lit) return null;
        if (lit.startsWith('#')) { const h = hexToRgb(lit); return h ? [...h, 1] : null; }
        const m = lit.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)/i);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1] : null;
      };
      for (const t of parseInlineHexThemeTargets(line, polarity)) {
        const baseBg = t.polarity === 'dark' ? [15, 23, 42] : [255, 255, 255];
        const bgRgba = parseLitRgba(t.bgLit);
        const bgRgb = bgRgba ? compositeRgba(bgRgba, baseBg) : baseBg;
        const fgRgba = parseLitRgba(t.fgLit);
        const fgRgb = fgRgba ? compositeRgba(fgRgba, bgRgb) : null;
        if (fgRgb && contrastRatio(fgRgb, bgRgb) < minRatio) {
          pushHit({
            startLine: lno, endLine: lno, stage: 2, severity: 'medium', batchable: true,
            rule: 'THEME_LOW_CONTRAST_TEXT', snippet: line.trim().slice(0, 115),
            fixHint: `Inline color (${t.fgLit}) achieves only ${contrastRatio(fgRgb, bgRgb).toFixed(2)}:1 (<${minRatio.toFixed(1)}:1) on ${t.polarity} surface; use high-contrast Daytime #0f172a/#334155/#475569 (or token.colorText / token.colorTextSecondary).`
          });
          break;
        }
      }
    }

    if (!fileHasResizeObserver && !isFrameworkWidgetSurface && !/(?:ContextMenu|Tooltip|Popover|Dropdown)/i.test(baseName)) {
      const isVirtualOrGrid = /\b(?:useVirtualizer|useWindowVirtualizer|VirtualList)\b|gridTemplateColumns\s*:[^\n]*repeat\(/.test(line);
      const isStatefulViewportSnap = /\b(?:innerWidth|innerHeight|clientWidth)\b/.test(line) && /\b(?:useState|useMemo|useRef|const\s+\[|const\s+[A-Za-z0-9_$]+\s*=)\b/.test(line);
      if (isVirtualOrGrid || isStatefulViewportSnap) structuralSignals.unobservedDynamicLayouts.push(`${relPath}:${lno} (${line.trim().slice(0, 70)})`);
    }
    if (/\b(?:activeTab|currentTab|selectedTab|activeView|currentView|viewTab|pageTab|setActiveTab|setCurrentTab)\b/.test(line) &&
        /\b(?:useState|ref|use[A-Z][A-Za-z0-9_]*Store|create)\b/.test(line)) {
      structuralSignals.tabAndViewSwitchers.push(`${relPath}:${lno} (localUrlSync=${fileHasUrlSync})`);
      const isModalFile = /(?:Modal|Dialog|Drawer|Popover|Sheet)/i.test(baseName);
      const multiTabTargets = (content.match(/<(?:Tabs|TabPane|TabsTrigger|TabsContent|a-tab-pane|el-tab-pane)\b|\brole=["']tab["']|\bset(?:Active|Current|Selected)Tab\s*\(|\b(?:activeTab|currentTab|selectedTab)\s*===\s*["'`]/g) || []).length >= 2;
      if (!fileHasUrlSync && !isModalFile && multiTabTargets) {
        pushHit({ startLine: lno, endLine: lno, stage: 1, severity: 'medium', batchable: false, rule: 'TAB_SWITCHER_MISSING_URL_SYNC', snippet: line.trim().slice(0, 115), fixHint: HINTS.TAB_SWITCHER_MISSING_URL_SYNC });
      }
    }
    if (/\b(?:useQuery|useInfiniteQuery|useSWR|useAsyncData)\s*\(/.test(codeOnly)) {
      structuralSignals.asyncDataViews.push(`${relPath}:${lno} (mentionsErrorInFile=${fileMentionsError})`);
      if (!fileMentionsError) {
        pushHit({ startLine: lno, endLine: lno, stage: 1, severity: 'medium', batchable: false, rule: 'QUERY_MISSING_ERROR_STATE', snippet: line.trim().slice(0, 115), fixHint: HINTS.QUERY_MISSING_ERROR_STATE });
      }
    }
  }

  // [#8] FORM_HYDRATION_DIRTY_TRAP: catch setFieldsValue + onFieldsChange / unreset isFieldsTouched statically BEFORE browser testing!
  const usesBuggyTouchHook = /\bonFieldsChange\b|\bisFieldsTouched\s*\(\s*\)/.test(content);
  const hasSafeUserValuesGuard = /\bonValuesChange\b/.test(content) && /set[A-Za-z0-9_]*Dirty\s*\(\s*false\s*\)|dirtyRef\.current\s*=\s*false/.test(content);
  const programmaticTouchRisk = Boolean(setFieldsLine !== null && usesBuggyTouchHook && !hasSafeUserValuesGuard);

  if (programmaticTouchRisk) {
    pushHit({
      startLine: setFieldsLine, endLine: setFieldsLine, stage: 1, severity: 'high', batchable: false,
      rule: 'FORM_HYDRATION_DIRTY_TRAP',
      snippet: lines[setFieldsLine - 1].trim().slice(0, 115),
      fixHint: HINTS.FORM_HYDRATION_DIRTY_TRAP
    });
  }

  if ((firstFormTagLine !== null && editableFormControlCount >= 2) || setFieldsLine !== null) {
    const fLine = firstFormTagLine || setFieldsLine || 1;
    structuralSignals.formsAndDirtyCandidates.push(
      `${relPath}:${fLine} (controls=${editableFormControlCount}, localExitGuard=${fileHasExitGuard}${programmaticTouchRisk ? ', setFieldsValueTouchedRisk=true' : ''})`
    );
    const isExemptAuthOrSearch = isStatelessFilterOrSearchForm(lines, firstFormTagLine, content, baseName);
    const hasRealFormLifecycle = /\b(?:onSubmit|handleSubmit|useForm)\b|<Form\.Item\b|type=["']submit["']|<(?:Modal|Drawer|Dialog|a-modal|a-drawer)\b/.test(content);
    if (firstFormTagLine !== null && editableFormControlCount >= 2 && !fileHasExitGuard && !programmaticTouchRisk && !isExemptAuthOrSearch && hasRealFormLifecycle) {
      pushHit({ startLine: fLine, endLine: fLine, stage: 1, severity: 'medium', batchable: false, rule: 'FORM_MISSING_DIRTY_EXIT_GUARD', snippet: lines[fLine - 1].trim().slice(0, 115), fixHint: HINTS.FORM_MISSING_DIRTY_EXIT_GUARD });
    }
  }

  const branchBuckets = new Map();
  for (const p of nonLoopPrimaryCtas) {
    if (!branchBuckets.has(p.branchKey)) branchBuckets.set(p.branchKey, []);
    branchBuckets.get(p.branchKey).push(p);
  }
  for (const group of branchBuckets.values()) {
    if (group.length >= 2) {
      for (const p of group) {
        pushHit({
          startLine: p.startLine, endLine: p.endLine, stage: 2, severity: 'medium', batchable: false, rule: 'MULTI_PRIMARY_CTA', snippet: p.snippet,
          fixHint: `Found ${group.length} concurrent solid Primary CTAs in same render branch; keep <=1 Primary per region and demote secondary/delete actions.`
        });
      }
    }
  }

  if (jargonTriggerLines.length >= 5) {
    pushHit({
      startLine: jargonTriggerLines[0], endLine: jargonTriggerLines[0], stage: 2, severity: 'medium', batchable: false, rule: 'JARGON_ICON_OVERFLOW',
      snippet: `${jargonTriggerLines.length} info/? triggers in file (lines ${jargonTriggerLines.slice(0, 6).join(', ')})`,
      fixHint: HINTS.JARGON_ICON_OVERFLOW
    });
  }

  const softCap = profile.componentLinesSoftCap || profile.maxComponentLines || 400;
  const hardCap = profile.componentLinesHardCap || 700;
  let lineCapGuard = null;
  if (lines.length > hardCap) lineCapGuard = `${relPath} (${lines.length} > ${hardCap} repo hard cap: split sub-components during Mode A edits)`;
  else if (lines.length > softCap) lineCapGuard = `${relPath} (${lines.length} > ${softCap} soft cap; hard=${hardCap})`;

  for (const ec of entityCandidates) structuralSignals.entityRenderers.push(`${relPath}:${ec.startLine}-${ec.endLine} (${ec.label})`);

  const fileHash = crypto.createHash('sha1').update(content).digest('hex').slice(0, 12);
  const semanticSurfaceTags = [];
  if (!isFrameworkWidgetSurface && (/(?:^|\/)(?:pages|routes|views|screens|app)\//i.test(relPath) || /(?:Page|View|Screen|TabView|Modal|Dialog|Drawer|Sidebar|Toolbar|Bar|Header|Stage|Panel|Form|Editor|Workspace)\.(?:[jt]sx?|vue|svelte|html)$/i.test(baseName))) {
    semanticSurfaceTags.push('route-or-view');
  }
  if (structuralSignals.entityRenderers.length > 0) semanticSurfaceTags.push('entity-renderer');
  if (structuralSignals.tabAndViewSwitchers.length > 0) semanticSurfaceTags.push('tab-switcher');
  if (structuralSignals.formsAndDirtyCandidates.length > 0) semanticSurfaceTags.push('form-surface');
  if (structuralSignals.asyncDataViews.length > 0) semanticSurfaceTags.push('async-data');
  if (structuralSignals.unobservedDynamicLayouts.length > 0) semanticSurfaceTags.push('dynamic-layout');
  if (semanticSurfaceTags.length === 0 && /\b(?:onClick|@click|onSubmit|useState|useReducer|useSearchParams|popstate|pushState|replaceState|fetch)\b/.test(content)) {
    semanticSurfaceTags.push('interactive-component');
  }

  return {
    fileHash,
    requiresSemanticAudit: semanticSurfaceTags.length > 0,
    semanticSurfaceTags,
    programmaticTouchRisk,
    lineCapGuard
  };
}

export function isDedicatedUrlSyncHookPath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/');
  const base = path.posix.basename(norm);
  if (/(?:Utils?|Helpers?|Constants?|Config|Api|Client|Service|Types?)\.[jt]sx?$/i.test(base)) return false;
  return /(?:^|\/)hooks\//i.test(norm) || /^(?:use[-_A-Z]|.*(?:url|route|query|tab)[-_]?sync)/i.test(base);
}

export function buildUrlHookPseudoScannedFiles(urlSyncHooks, scannedFiles, absRoot, profile) {
  const existingSet = new Set(scannedFiles.map((s) => s.file));
  const repoHasPopstate = (urlSyncHooks || []).some((h) => /\bpopstate\b/.test(h)) ||
    scannedFiles.some((sf) => { try { return /\bpopstate\b/.test(fs.readFileSync(path.join(absRoot, sf.file), 'utf8')); } catch { return false; } });
  const disabled = new Set(profile?.ruleOverrides?.disabledRules || []);
  const out = [];
  for (const hStr of (urlSyncHooks || [])) {
    if (hStr.startsWith('...')) continue;
    const [rel, rest = ''] = hStr.split(':');
    if (existingSet.has(rel)) continue;
    const full = path.join(absRoot, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    const lineNo = Number((rest.match(/^(\d+)/) || [])[1] || 1);
    const writesHistory = /pushState|replaceState/.test(rest);
    const missingPopstate = writesHistory && !repoHasPopstate && !disabled.has('URL_SYNC_MISSING_POPSTATE');
    if (!missingPopstate) continue;
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    out.push({
      file: rel,
      lineCount: lines.length,
      isUrlSyncModule: true,
      riskTier: 'tier1-high',
      surfacePolarity: profile?.themePolarity || 'light',
      semanticSurfaceTags: ['tab-switcher'],
      requiresSemanticAudit: true,
      hotspots: [{
        lines: String(lineNo), count: 1, stage: 1, severity: 'medium', batchable: false,
        rule: 'URL_SYNC_MISSING_POPSTATE',
        snippet: (lines[lineNo - 1] || '').trim().slice(0, 115),
        fixHint: HINTS.URL_SYNC_MISSING_POPSTATE
      }]
    });
  }
  return out;
}
