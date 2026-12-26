import fs from 'node:fs';
import path from 'node:path';
import { SETS, PATTERNS, HINTS, isScopedIgnored, isSharedPrimitivePath } from './catalog.js';
import {
  computeMapLoopLines,
  extractOpeningTags,
  inferFilePolarity,
  extractLocalClassMap,
  extractOwnClassText,
  expandTagWithClassMap,
  hasInlineUxIgnore,
  isTagDisabled,
  isInteractiveTag,
  stripVariantPrefixedUtilities,
  isUnconditionalSolidPrimaryButton,
  coalesceHotspots
} from './jsx-parser.js';
import { evaluateOpticalTextAndControlBorders } from './optical-text-contrast.js';
import { extractEntityCandidates } from './entity-cluster.js';
import { evaluateStage1AndTypographyTagRules } from './baseline-and-route-hooks.js';
import { checkSurfaceCamouflage, classifyOpticalCoverageForControl } from './color-contrast.js';
import { runLineAndSurfaceProbes } from './line-and-surface-probes.js';
import { computeJsxRegionIdByLine, splitThemePolarityBranches, runProjectConventionAndCustomRules } from './region-and-custom-rules.js';

export function scanFile(filePath, rootDir, profile, options = {}) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.length === 0 ? [] : content.replace(/\r?\n$/, '').split(/\r?\n/);
  const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
  const baseName = path.basename(relPath);
  const polarity = inferFilePolarity(content, profile.themePolarity);
  const disabledRuleSet = new Set(profile?.ruleOverrides?.disabledRules || []);
  const scopedIgnores = profile?.ruleOverrides?.scopedIgnores || [];
  if (profile?.desktopOnlyTouchExempt) disabledRuleSet.add('MOBILE_SUB_16PX_INPUT');

  const localClassMap = extractLocalClassMap(content);
  const expandLineClasses = (str, keepVariants = false) => keepVariants ? expandTagWithClassMap(str, localClassMap) : stripVariantPrefixedUtilities(expandTagWithClassMap(str, localClassMap));
  const fileHasDualSwitch = /\bdark:(?:bg|text|border|ring)-/.test(content) || /\b(?:isDark(?:Mode|Theme)?|darkMode|colorMode)\b|theme\s*===\s*["'](?:dark|light)["']/.test(content);
  const forceDual = Boolean(fileHasDualSwitch || (profile?.themePolarity === 'dual' && profile?.conventionsConfig?.enforceDualThemeTokens !== false));
  const cssVars = options.cssVars || null;

  const hasTailwind = Boolean(profile?.uiLibraries?.includes('tailwindcss'));
  const fileHasAutogrowHelper = /\b(?:autoSize|autosize|field-sizing|scrollHeight)\b/.test(content);
  const fileHasResizeObserver = /\b(?:ResizeObserver|matchMedia|measureElement)\b|addEventListener\(\s*["']resize["']/.test(content);
  const fileHasUrlSync = /\b(?:useSearchParams|URLSearchParams|pushState|replaceState|useRouter|useNavigate|useLocation|useRoute)\b|\broute\.query\b|\brouter\.(?:push|replace)\b|\bwindow\.location\.search\b/.test(content);
  const fileHasExitGuard = /\b(?:beforeunload|useBlocker|usePrompt|onBeforeRouteLeave|isDirty|dirtyFields|isFieldsTouched)\b|maskClosable=\{\s*false\s*\}|:mask-closable=["']false["']/.test(content);
  const fileHasMultiColCollection = /\bgrid-cols-(?:[2-9]|1[0-2]|\[repeat)\b|\buseVirtualizer\b|<Table\b|<a-table\b|<el-table\b|<table\b/.test(content);
  let editableFormControlCount = 0;
  let firstFormTagLine = null;
  const isSingletonOverlayFile = /(?:Floating|Global|Player|Shell|Header|Navbar|ContextMenu|Tooltip|Popover|Dropdown)/i.test(baseName);
  const fileHasFormContainer = /<(?:form|Form|a-form|el-form)\b/.test(content);
  const isRepeatingItemComponent = !isSingletonOverlayFile && !fileHasFormContainer &&
    /(?:Card|Row|Tile|ListItem|GridItem)s?\.(?:[jt]sx?|vue|svelte)$/i.test(baseName) &&
    !/(?:Modal|Dialog|Drawer|Page|View|Layout)\./i.test(baseName);
  const isRepeatingPerfSurface = isRepeatingItemComponent || (!isSingletonOverlayFile && /(?:Primitives|ProgressPanel)s?\.(?:[jt]sx?|vue|svelte)$/i.test(baseName));
  const isDedicatedModalPrimitive = (isSharedPrimitivePath(relPath) && /(?:Modal|Dialog|Drawer)/i.test(baseName)) ||
    (/(?:^|\/)(?:components|ui|common|shared)\//.test(relPath) && /^(?:BaseModal|AppModal|SharedModal|CommonModal|ModalShell|DialogShell|DrawerShell|ModalWrapper|ModalContainer|ModalPrimitive|Dialog|Drawer|Confirm.*Modal)\./i.test(baseName));
  const fileMentionsError = /\b(?:isError|error\b|onError|throwOnError|ErrorBoundary|QueryErrorState)\b/.test(content);
  const isFrameworkWidgetSurface = /(?:\b(?:ag-grid|AgGridReact|ICellRendererParams|CustomCellRendererProps|ValueFormatterParams|reactflow|cytoscape|echarts|konva|d3)\b|@xyflow\/react|@antv\/(?:g6|x6))/.test(content) ||
    /(?:CellRenderer|NodeRenderer|GraphNode|CanvasNode|FlowNode|CustomEdge|CustomNode)\.(?:[jt]sx?|vue|svelte)$/i.test(baseName);

  const structuralSignals = {
    entityRenderers: [],
    tabAndViewSwitchers: [],
    formsAndDirtyCandidates: [],
    asyncDataViews: [],
    unobservedDynamicLayouts: []
  };

  const entityCandidates = (disabledRuleSet.has('CROSS_FILE_ENTITY_CARD_DRIFT') || isScopedIgnored(relPath, 'CROSS_FILE_ENTITY_CARD_DRIFT', profile)) ? [] : extractEntityCandidates(lines, relPath).filter((ec) => !hasInlineUxIgnore(lines, ec.startLine, 'CROSS_FILE_ENTITY_CARD_DRIFT'));
  const inMapLines = computeMapLoopLines(lines);
  for (const ec of entityCandidates) {
    if (!/(?:Floating|Global|Player)/i.test(ec.label)) {
      for (let li = ec.startLine - 1; li < Math.min(lines.length, ec.endLine); li++) inMapLines[li] = true;
    }
  }

  const regionIdByLine = computeJsxRegionIdByLine(lines);
  const tags = extractOpeningTags(lines, inMapLines);
  const hits = [];
  let decorativeMicroBadgeCount = 0;
  const opticalStats = { interactiveControlsTotal: 0, staticallyEvaluated: 0, exemptGhostOrMedia: 0, unresolvableRuntimeOrCssVar: 0 };

  const pushHit = (hit) => {
    if (disabledRuleSet.has(hit.rule)) return;
    if (isScopedIgnored(relPath, hit.rule, profile)) return;
    if (hasInlineUxIgnore(lines, hit.startLine, hit.rule)) return;
    hits.push(hit);
  };

  const nonLoopPrimaryCtas = [];
  const jargonTriggerLines = [];

  for (const tag of tags) {
    const { tagName, isPascal, isSelfClosing, startLine, endLine, rawTag, inlineInner, inMapLoop } = tag;
    const pushTagHit = (hit) => pushHit({ tagName, ...hit });
    const expandedTag = expandTagWithClassMap(rawTag, localClassMap);
    const ownClasses = extractOwnClassText(rawTag, localClassMap);
    const semanticAttrs = (expandedTag.match(/\b(?:role|aria-[a-z-]+|type|variant|style)=\s*(?:["'][^"']*["']|\{[^{}]*\})|\bdisabled\b/g) || []).join(' ');
    const ownStyleTag = `${ownClasses} ${semanticAttrs}`.trim();
    const flatSnippet = rawTag.replace(/\s+/g, ' ').trim().slice(0, 115);
    const disabledHere = isTagDisabled(expandedTag);
    const baseUtilitiesOnly = stripVariantPrefixedUtilities(ownClasses || expandedTag);
    const interactiveHere = isInteractiveTag(tag);

    const { insideFrameworkDom, decorativeMicroDelta } = evaluateStage1AndTypographyTagRules({
      tag, content, lines, baseName, profile, options,
      expandedTag, ownClasses, baseUtilitiesOnly, flatSnippet,
      interactiveHere, fileHasAutogrowHelper, isRepeatingPerfSurface,
      isDedicatedModalPrimitive, isFrameworkWidgetSurface, pushTagHit
    });
    decorativeMicroBadgeCount += decorativeMicroDelta;

    // LOOP_REPEATED_PRIMARY_CTA & MULTI_PRIMARY_CTA (35-line ancestor hover/edit window + top-level return branching)
    if (SETS.buttonTags.has(tagName) && !disabledHere && isUnconditionalSolidPrimaryButton(ownStyleTag)) {
      const ancWin35 = lines.slice(Math.max(0, startLine - 35), startLine).join('\n');
      const hasAncestorHoverReveal = (/\bopacity-0\b/.test(ancWin35) && /(?:group-hover|hover|focus-within):opacity-100/.test(ancWin35)) ||
        (/\bhidden\b/.test(ancWin35) && /(?:group-hover|hover|focus-within):(?:flex|inline-flex|block|inline-block|grid)/.test(ancWin35));
      const hasSingleItemEditGuard = PATTERNS.singleItemEditBranchRe.test(ancWin35) || PATTERNS.singleItemEditFlagRe.test(ancWin35);

      if (inMapLoop || isRepeatingItemComponent) {
        if (!hasAncestorHoverReveal && !hasSingleItemEditGuard) {
          pushTagHit({ startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'LOOP_REPEATED_PRIMARY_CTA', snippet: flatSnippet, fixHint: HINTS.LOOP_REPEATED_PRIMARY_CTA });
        }
      } else if (!hasAncestorHoverReveal) {
        const preCtx = lines.slice(Math.max(0, startLine - 6), startLine).join('\n');
        const condMatch = preCtx.match(/(\{[^{}\n]*(?:&&|\?)\s*\(?)\s*$/);
        const branchKey = `${regionIdByLine[startLine - 1]}:${condMatch ? startLine - 1 : 'region'}`;
        nonLoopPrimaryCtas.push({ startLine, endLine, snippet: flatSnippet, branchKey });
      }
    }

    if ((inMapLoop || isRepeatingPerfSurface) && !isSingletonOverlayFile && !/\bfixed\b/.test(baseUtilitiesOnly) && PATTERNS.expensiveLoopEffectRe.test(baseUtilitiesOnly)) {
      pushTagHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'LOOP_EXPENSIVE_VISUAL_EFFECT', snippet: flatSnippet, fixHint: HINTS.LOOP_EXPENSIVE_VISUAL_EFFECT });
    }

    // Universal Optical Contrast & Compositing Engine + Honest Optical Coverage Accounting
    if (!disabledHere) {
      const camo = insideFrameworkDom ? null : checkSurfaceCamouflage(tag, baseUtilitiesOnly, ownStyleTag, lines, polarity, expandLineClasses, cssVars, interactiveHere, forceDual);
      if (camo) {
        pushTagHit({ startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'SURFACE_CAMOUFLAGE_CONTROL', snippet: flatSnippet, fixHint: camo.fixHint });
      }
      if (interactiveHere && !insideFrameworkDom) {
        opticalStats.interactiveControlsTotal += 1;
        const antdFaintCamo = (!camo && interactiveHere && /\btoken\.colorFill(?:Quaternary|Tertiary)\b/.test(rawTag) && !/\btoken\.colorBorder\b/.test(rawTag));
      if (antdFaintCamo) pushTagHit({ startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'SURFACE_CAMOUFLAGE_CONTROL', snippet: flatSnippet, fixHint: 'Interactive control uses faint AntD token.colorFillQuaternary/Tertiary (~1.05-1.12:1) without token.colorBorder; step up to token.colorFillSecondary, token.colorBgElevated + token.colorBorder, or <Button>.' });
      const covKind = classifyOpticalCoverageForControl(tag, ownStyleTag, polarity, cssVars, camo || antdFaintCamo, rawTag);
        if (covKind === 'evaluated-pass' || covKind === 'evaluated-fail') opticalStats.staticallyEvaluated += 1;
        else if (covKind === 'unresolvable-runtime-or-cssvar') opticalStats.unresolvableRuntimeOrCssVar += 1;
        else opticalStats.exemptGhostOrMedia += 1;
      }
    }

    const polBranches = splitThemePolarityBranches(ownClasses, polarity, forceDual);
    let firedSemanticClash = false;
    if (!disabledHere) {
      for (const pb of polBranches) {
        const pbBase = stripVariantPrefixedUtilities(pb.text);
        const fail500 = /\bbg-(?:red|rose|amber|orange|yellow|emerald|green|teal|cyan|sky|lime)-500(?![/-])\b/.test(pbBase) && /\btext-white\b/.test(pbBase);
        const darkSunken = pb.polarity === 'dark' && /\btext-(?:red|rose|amber|emerald|blue|indigo)-(?:600|700|800)(?![/-])\b/.test(pbBase) && !/\bbg-(?:red|rose|amber|emerald|blue|indigo|white)-(?:50|100|200)\b/.test(pbBase);
        const lightPastelLeak = pb.polarity === 'light' && /\bbg-(?:red|rose|amber|emerald|teal|cyan|sky|blue|indigo|violet)-(?:400|500)\/(?:5|10|15|20|25|30)\b/.test(pbBase) && /\btext-(?:red|rose|amber|emerald|teal|cyan|sky|blue|indigo|violet)-(?:50|100|200|300)(?![/-])\b/.test(pbBase);
        if (fail500 || darkSunken || lightPastelLeak) {
          firedSemanticClash = true;
          const recDanger = profile.tokenRules?.recommendedSecondaryDanger || 'polarity-matched semantic surface';
          const msg = fail500
            ? 'Solid -500 semantic fill with text-white fails WCAG 4.5:1 (<4.0:1); use -600/-700 fill (bg-red-600, bg-emerald-700) or dark text on light -50/-100 tint.'
            : (lightPastelLeak
                ? 'Dark-mode translucent tint + pastel -100..-300 text is nearly invisible (~1.3:1) in Daytime light mode; use bg-*-50 text-*-700|800 border-*-200 (dual: pair with dark:bg-*-500/15 dark:text-*-200).'
                : `Dark-shade semantic text on dark branch fails contrast; use ${recDanger}.`);
          pushTagHit({ startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'SEMANTIC_COLOR_POLARITY_CLASH', snippet: flatSnippet, fixHint: msg });
          break;
        }
      }
    }
    if (/(?:InfoCircle|QuestionCircle|HelpCircle)/i.test(tagName) || /\bcursor-help\b/.test(expandedTag) || inlineInner === '?') jargonTriggerLines.push(startLine);
    if (!disabledHere && hasTailwind && !insideFrameworkDom) {
      const { textFailure, borderFailure, degradedRequiresDom } = evaluateOpticalTextAndControlBorders({
        tag, ownClasses, lines, polarity, expandLineClasses, cssVars, forceDual
      });
      if (degradedRequiresDom && !interactiveHere) opticalStats.unresolvableRuntimeOrCssVar += 1;
      if (textFailure && !firedSemanticClash) {
        pushTagHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'THEME_LOW_CONTRAST_TEXT', snippet: flatSnippet, fixHint: textFailure.fixHint });
      }
      if (borderFailure) {
        pushTagHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'THEME_LOW_CONTRAST_CONTROL_BORDER', snippet: flatSnippet, fixHint: borderFailure.fixHint });
      }
    }

    if (/\bshadow-2xl\b/.test(expandedTag)) {
      const ctxText = lines.slice(Math.max(0, startLine - 6), Math.min(lines.length, endLine + 3)).join('\n');
      const isTopModalOrFloat = /role=["'](?:dialog|alertdialog)["']|\baria-modal\b|<Modal\b|<a-modal\b|<dialog\b/.test(ctxText) ||
        (/\bfixed\b/.test(expandedTag) && !/\b(?:menu|popover|tooltip|dropdown|toast)\b/i.test(expandedTag));
      pushTagHit({
        startLine, endLine, stage: 2, severity: isTopModalOrFloat ? 'low' : 'medium', batchable: true,
        rule: isTopModalOrFloat ? 'MODAL_SHADOW_TOKEN_DRIFT' : 'EXCESS_ELEVATION_SHADOW', snippet: flatSnippet,
        fixHint: isTopModalOrFloat ? HINTS.MODAL_SHADOW_TOKEN_DRIFT : HINTS.EXCESS_ELEVATION_SHADOW
      });
    }

    if (/^(?:form|Form|a-form|el-form)$/.test(tagName) && firstFormTagLine === null) firstFormTagLine = startLine;
    if (SETS.formControlTags.has(tagName) && !disabledHere && !/\b(?:readOnly|readonly)\b|\btype=["'](?:hidden|search|submit|button|reset)["']/i.test(rawTag)) editableFormControlCount += 1;

    if (fileHasMultiColCollection && SETS.layoutBoxTags.has(tagName)) {
      const hasNarrowMaxW = /\bmax-w-(?:xl|2xl|3xl|4xl|5xl|prose|screen-sm|screen-md|screen-lg)\b/.test(baseUtilitiesOnly);
      const hasWideOverride = /\b(?:lg|xl|2xl):max-w-(?:6xl|7xl|full|none|screen-xl|screen-2xl)\b/.test(expandedTag);
      const nearCtx = lines.slice(Math.max(0, startLine - 6), endLine).join('\n');
      const insideOverlay = /role=["'](?:dialog|alertdialog)["']|\baria-modal\b|\bfixed\b|<Modal\b|<Drawer\b|<a-modal\b|<a-drawer\b|<dialog\b/.test(nearCtx);
      if (hasNarrowMaxW && !hasWideOverride && !insideOverlay) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'COLLECTION_NARROW_MAX_WIDTH', snippet: flatSnippet, fixHint: HINTS.COLLECTION_NARROW_MAX_WIDTH });
      }
    }

    if ((SETS.buttonTags.has(tagName) || /\brole=["']tab["']/.test(rawTag)) && !isSelfClosing && inlineInner !== null) {
      const visibleText = inlineInner.replace(/<[^>]*>/g, '').trim();
      const hasNarrowFixedW = /\bw-(?:10|11|12|14|16|20|24|\[(?:3\d|[4-9]\d)px\])\b/.test(baseUtilitiesOnly);
      const isIconGeometry = /\b(?:aspect-square|rounded-full|h-(?:8|9|10|11|12)\s+w-(?:8|9|10|11|12)|w-(?:8|9|10|11|12)\s+h-(?:8|9|10|11|12))\b/.test(baseUtilitiesOnly);
      if (visibleText.length >= 2 && hasNarrowFixedW && !isIconGeometry) {
        pushTagHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: false, rule: 'FIXED_WIDTH_TEXT_CONTROL', snippet: flatSnippet, fixHint: HINTS.FIXED_WIDTH_TEXT_CONTROL });
      }
    }

    if ((SETS.readableTextTags.has(tagName) || tagName === 'span' || tagName === 'div') &&
        /\bleading-none\b/.test(baseUtilitiesOnly) && /\b(?:overflow-hidden|truncate|line-clamp-\d+)\b/.test(baseUtilitiesOnly)) {
      pushTagHit({ startLine, endLine, stage: 2, severity: 'low', batchable: true, rule: 'CJK_TIGHT_LINE_HEIGHT', snippet: flatSnippet, fixHint: HINTS.CJK_TIGHT_LINE_HEIGHT });
    }
  }

  runProjectConventionAndCustomRules({ content, lines, tags, relPath, profile, pushHit });
  const { fileHash, requiresSemanticAudit, semanticSurfaceTags, programmaticTouchRisk, lineCapGuard } = runLineAndSurfaceProbes({
    content, lines, relPath, baseName, profile, polarity,
    fileHasResizeObserver, fileHasUrlSync, fileHasExitGuard, fileMentionsError, isFrameworkWidgetSurface,
    firstFormTagLine, editableFormControlCount,
    nonLoopPrimaryCtas, jargonTriggerLines, entityCandidates,
    structuralSignals, pushHit
  });

  return {
    file: relPath,
    fileHash,
    lineCount: lines.length,
    decorativeMicroBadgeCount,
    isFrameworkWidgetSurface,
    opticalStats,
    requiresSemanticAudit,
    semanticSurfaceTags,
    programmaticTouchRisk,
    lineCapGuard,
    surfacePolarity: polarity,
    rawHits: hits,
    entityCandidates,
    structuralSignals,
    r6DegradedRequiresDom: opticalStats.unresolvableRuntimeOrCssVar > 0,
    hotspots: coalesceHotspots(hits, lines)
  };
}
