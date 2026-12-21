import fs from 'node:fs';
import path from 'node:path';
import { SETS, PATTERNS, HINTS } from './catalog.js';
import {
  computeMapLoopLines,
  extractOpeningTags,
  inferFilePolarity,
  extractLocalClassMap,
  expandTagWithClassMap,
  hasInlineUxIgnore,
  isTagDisabled,
  isInteractiveTag,
  isExplanatoryTitleString,
  isExemptNonSemanticClick,
  stripVariantPrefixedUtilities,
  extractTopLevelTitleLiteral,
  isUnconditionalSolidPrimaryButton,
  coalesceHotspots
} from './jsx-parser.js';
import { extractEntityCandidates } from './entity-cluster.js';
import { checkSurfaceCamouflage } from './color-contrast.js';
import { runLineAndSurfaceProbes } from './line-and-surface-probes.js';

function isScopedIgnored(relPath, rule, scopedIgnores) {
  if (!Array.isArray(scopedIgnores) || scopedIgnores.length === 0) return false;
  for (const item of scopedIgnores) {
    if (!item || !item.file) continue;
    const normFile = String(item.file).replace(/\\/g, '/');
    const fileMatches = relPath === normFile || relPath.endsWith(`/${normFile}`) || normFile.endsWith(`/${relPath}`);
    const ruleMatches = !item.rule || item.rule === '*' || item.rule === rule;
    if (fileMatches && ruleMatches) return true;
  }
  return false;
}

function computeTopLevelReturnGroups(lines) {
  const groups = new Array(lines.length).fill(0);
  let braceDepth = 0;
  let curGroup = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Only split render branches on top-level component guard clauses (braceDepth <= 1), never nested callbacks!
    if (braceDepth <= 1 && /^\s*if\s*\([^)]*\)\s*(?:\{\s*)?return\b/.test(line)) {
      curGroup += 1;
    }
    groups[i] = curGroup;
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '{') braceDepth += 1;
      else if (line[c] === '}' && braceDepth > 0) braceDepth -= 1;
    }
    if (braceDepth <= 1 && /^\s*if\s*\([^)]*\)\s*return\b.*;\s*$/.test(line)) {
      curGroup += 1;
    }
  }
  return groups;
}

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
  const expandLineClasses = (str) => stripVariantPrefixedUtilities(expandTagWithClassMap(str, localClassMap));
  const cssVars = options.cssVars || null;

  const lowTextRe = new RegExp(
    polarity === 'dark'
      ? '\\b(?:placeholder:)?text-(?:slate|gray|zinc|neutral)-(?:500|600)(?![/-])\\b'
      : '\\b(?:placeholder:)?text-(?:slate|gray|zinc|neutral)-(?:300|400)(?![/-])\\b'
  );
  const lowBorderRe = new RegExp(
    polarity === 'dark'
      ? '\\bborder-(?:slate|gray|zinc|neutral)-(?:700|800|900)(?![/-])\\b'
      : '\\bborder-(?:slate|gray|zinc|neutral)-(?:100|200)(?![/-])\\b'
  );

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
  const isDedicatedModalPrimitive = (/(?:^|\/)(?:ui|common|shared)\//.test(relPath) && /(?:Modal|Dialog|Drawer)/i.test(baseName)) ||
    (/(?:^|\/)(?:components|ui|common|shared)\//.test(relPath) && /^(?:BaseModal|AppModal|SharedModal|CommonModal|Dialog|Drawer|Confirm.*Modal)\./i.test(baseName));
  const fileMentionsError = /\b(?:isError|error\b|onError|throwOnError|ErrorBoundary|QueryErrorState)\b/.test(content);

  const structuralSignals = {
    entityRenderers: [],
    tabAndViewSwitchers: [],
    formsAndDirtyCandidates: [],
    asyncDataViews: [],
    unobservedDynamicLayouts: []
  };

  const entityCandidates = disabledRuleSet.has('CROSS_FILE_ENTITY_CARD_DRIFT') ? [] : extractEntityCandidates(lines, relPath);
  const inMapLines = computeMapLoopLines(lines);
  for (const ec of entityCandidates) {
    if (!/(?:Floating|Global|Player)/i.test(ec.label)) {
      for (let li = ec.startLine - 1; li < Math.min(lines.length, ec.endLine); li++) inMapLines[li] = true;
    }
  }

  const earlyReturnGroupByLine = computeTopLevelReturnGroups(lines);
  const tags = extractOpeningTags(lines, inMapLines);
  const hits = [];
  let decorativeMicroBadgeCount = 0;

  const pushHit = (hit) => {
    if (disabledRuleSet.has(hit.rule)) return;
    if (isScopedIgnored(relPath, hit.rule, scopedIgnores)) return;
    if (hasInlineUxIgnore(lines, hit.startLine, hit.rule)) return;
    hits.push(hit);
  };

  const nonLoopPrimaryCtas = [];
  const jargonTriggerLines = [];

  for (const tag of tags) {
    const { tagName, isPascal, isSelfClosing, startLine, endLine, rawTag, inlineInner, inMapLoop } = tag;
    const expandedTag = expandTagWithClassMap(rawTag, localClassMap);
    const flatSnippet = rawTag.replace(/\s+/g, ' ').trim().slice(0, 115);
    const disabledHere = isTagDisabled(expandedTag);
    const baseUtilitiesOnly = stripVariantPrefixedUtilities(expandedTag);
    const interactiveHere = isInteractiveTag(tag);

    if (!isPascal && !/^(?:iframe|svg|style|link|meta)$/i.test(tagName)) {
      const titleVal = extractTopLevelTitleLiteral(rawTag);
      if (titleVal !== null && (options.strictTitles || isExplanatoryTitleString(titleVal))) {
        pushHit({ startLine, endLine, stage: 1, severity: 'high', batchable: false, rule: 'HTML_NATIVE_TITLE', snippet: flatSnippet, fixHint: HINTS.HTML_NATIVE_TITLE });
      }
    }

    if ((tagName === 'div' || tagName === 'span') && /\b(?:onClick|@click)/.test(rawTag) && !/\b(?:role=|tabIndex|tabindex)\b/.test(rawTag) && !isExemptNonSemanticClick(rawTag)) {
      pushHit({ startLine, endLine, stage: 1, severity: 'high', batchable: false, rule: 'NON_SEMANTIC_CLICK', snippet: flatSnippet, fixHint: HINTS.NON_SEMANTIC_CLICK });
    }

    if (/\bfixed\s+inset-0\b/.test(expandedTag)) {
      const windowText = lines.slice(Math.max(0, startLine - 4), Math.min(lines.length, endLine + 15)).join('\n');
      const hasDialogRole = /role=["'](?:dialog|alertdialog)["']|\baria-modal\b|<Modal\b|<Drawer\b|<a-modal\b|<a-drawer\b|<dialog\b|\baria-hidden=["']true["']/.test(windowText);
      if (!hasDialogRole) {
        pushHit({ startLine, endLine, stage: 1, severity: 'high', batchable: false, rule: 'OVERLAY_MISSING_DIALOG_ROLE', snippet: flatSnippet, fixHint: HINTS.OVERLAY_MISSING_DIALOG_ROLE });
      } else if (profile?.hasSharedModalComponent && !isDedicatedModalPrimitive && /role=["'](?:dialog|alertdialog)["']/.test(windowText)) {
        pushHit({ startLine, endLine, stage: 1, severity: 'low', batchable: false, rule: 'ADHOC_MODAL_BYPASS', snippet: flatSnippet, fixHint: HINTS.ADHOC_MODAL_BYPASS });
      }
    }

    const isEdgeDrawer = /\binset-y-0\b|\btop-0\s+bottom-0\b|\bh-full\b|\bh-screen\b/.test(baseUtilitiesOnly) || /Drawer/i.test(baseName) || /Drawer/i.test(tagName);
    if (!isEdgeDrawer && (/role=["'](?:dialog|alertdialog)["']|\baria-modal=["']true["']/.test(rawTag) || /^(?:Modal|a-modal|BaseModal|AppModal)$/.test(tagName))) {
      const modalWin = lines.slice(Math.max(0, startLine - 25), Math.min(lines.length, endLine + 40)).join('\n');
      const hasFullscreenFallbackPair = (/\bfullscreen\b/i.test(expandedTag) && PATTERNS.standardModalVhCapRe.test(expandedTag)) ||
        (/\bfullscreen\b/i.test(content) && PATTERNS.standardModalVhCapRe.test(content) && !/\bmax-h-\[9[1-9]d?vh\]/.test(expandedTag));
      const hasExcessVh = !hasFullscreenFallbackPair && PATTERNS.excessModalVhRe.test(expandedTag);
      const hasHeightBound = hasFullscreenFallbackPair || /\bmax-h-|\bmaxHeight\b|\bcalc\(100d?vh|\bh-\[[^\]]*d?vh\]|\boverflow-y-auto\b|\boverflow-auto\b/.test(modalWin);
      if (hasExcessVh) {
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'MODAL_UNBOUNDED_HEIGHT', snippet: flatSnippet, fixHint: HINTS.MODAL_EXCESS_VH });
      } else if (!hasHeightBound && !isPascal) {
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'MODAL_UNBOUNDED_HEIGHT', snippet: flatSnippet, fixHint: HINTS.MODAL_MISSING_CAP });
      }
    }

    if (SETS.layoutBoxTags.has(tagName)) {
      const hasWideFixed = /\b(?:w-(?:72|80|96)|(?:min-)?w-\[(?:2[89]\d|[3-9]\d{2}|1\d{3})px\])\b/.test(baseUtilitiesOnly);
      const hasResponsiveOrOverlay = /\b(?:sm|md|lg|xl|2xl):(?:w-|max-w-|block|flex|grid|static|hidden)\b|\bmax-w-full\b|\bw-full\b|\bfixed\b|\babsolute\b|role=["'](?:dialog|alertdialog)["']/.test(expandedTag);
      if (hasWideFixed && !hasResponsiveOrOverlay) {
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'RIGID_WIDE_PANEL', snippet: flatSnippet, fixHint: HINTS.RIGID_WIDE_PANEL });
      }
    }

    if ((tagName === 'Spin' || tagName === 'a-spin') && !/\bdelay\b/.test(rawTag)) {
      pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: true, rule: 'SPIN_MISSING_DELAY', snippet: flatSnippet, fixHint: HINTS.SPIN_MISSING_DELAY });
    }

    if (SETS.formControlTags.has(tagName) && /\btext-(?:xs|sm)\b/.test(expandedTag) && !/\b(?:md|sm|lg):text-(?:xs|sm)\b|\btext-base\b/.test(expandedTag)) {
      pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: true, rule: 'MOBILE_SUB_16PX_INPUT', snippet: flatSnippet, fixHint: HINTS.MOBILE_SUB_16PX_INPUT });
    }

    if (SETS.textareaTags.has(tagName) || (tagName === 'el-input' && /type=["']textarea["']/.test(rawTag))) {
      const locksHeightOrResize = /\bresize-none\b|\bh-(?:\d+|\[[^\]]+\])\b/.test(baseUtilitiesOnly);
      const hasTagAutogrow = /\b(?:autoSize|autosize|field-sizing)\b/.test(expandedTag) || fileHasAutogrowHelper;
      if (locksHeightOrResize && !hasTagAutogrow) {
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'RIGID_TEXTAREA_NO_AUTOGROW', snippet: flatSnippet, fixHint: HINTS.RIGID_TEXTAREA_NO_AUTOGROW });
      }
    }

    if (SETS.singlelineInputTags.has(tagName)) {
      if (!PATTERNS.nonProseInputTypesRe.test(rawTag) && !PATTERNS.searchOrFilterInputRe.test(rawTag) && PATTERNS.longProseInputRe.test(rawTag)) {
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'LONG_TEXT_IN_SINGLELINE_INPUT', snippet: flatSnippet, fixHint: HINTS.LONG_TEXT_IN_SINGLELINE_INPUT });
      }
    }

    // LIST_IMAGE_MISSING_LAZY_DECODE: repeating list/card <img> without loading="lazy" or decoding="async"
    if (tagName === 'img' && (inMapLoop || isRepeatingPerfSurface)) {
      const isEagerPriority = /\bfetchPriority=["']high["']|\bloading=["']eager["']|\bpriority\b/i.test(rawTag);
      const hasLazyAndAsync = /\bloading=["']lazy["']/.test(rawTag) && /\bdecoding=["']async["']/.test(rawTag);
      if (!isEagerPriority && !hasLazyAndAsync) {
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: true, rule: 'LIST_IMAGE_MISSING_LAZY_DECODE', snippet: flatSnippet, fixHint: HINTS.LIST_IMAGE_MISSING_LAZY_DECODE });
      }
    }

    // SUB_12PX: flag readable/interactive <12px; omit decorative counter spans from hotspots unless --include-low
    const sub12Match = expandedTag.match(/\btext-\[(\d+)px\]/);
    if (sub12Match) {
      const px = Number(sub12Match[1]);
      if (px < 12) {
        const anc4 = lines.slice(Math.max(0, startLine - 4), Math.max(0, startLine - 1)).join('\n');
        const nearButtonAnc = (anc4.lastIndexOf('<button') > anc4.lastIndexOf('</button')) || (anc4.lastIndexOf('<a ') > anc4.lastIndexOf('</a>'));
        const isReadableOrInteractive = px <= 9 || SETS.readableTextTags.has(tagName) || interactiveHere || nearButtonAnc;
        if (isReadableOrInteractive) {
          pushHit({
            startLine, endLine, stage: 2, severity: px <= 9 ? 'high' : 'medium', batchable: true,
            rule: 'SUB_12PX_READABLE', snippet: flatSnippet,
            fixHint: `Sub-12px (${px}px) on readable/interactive <${tagName}> harms legibility; raise to >=12px (text-xs/text-sm).`
          });
        } else {
          decorativeMicroBadgeCount += 1;
          if (options.includeLow) {
            pushHit({
              startLine, endLine, stage: 2, severity: 'low', batchable: false, rule: 'SUB_12PX_BADGE', snippet: flatSnippet,
              fixHint: `Micro ${px}px badge on <${tagName}>; acceptable only for compact non-essential counters.`
            });
          }
        }
      }
    }

    if (/(?:font-size:\s*[\d.]+em\b|\btext-\[[\d.]+em\])/.test(expandedTag)) {
      pushHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'EM_FONT_UNIT', snippet: flatSnippet, fixHint: HINTS.EM_FONT_UNIT });
    }

    // LOOP_REPEATED_PRIMARY_CTA & MULTI_PRIMARY_CTA (35-line ancestor hover/edit window + top-level return branching)
    if (SETS.buttonTags.has(tagName) && !disabledHere && isUnconditionalSolidPrimaryButton(expandedTag)) {
      const ancWin35 = lines.slice(Math.max(0, startLine - 35), startLine).join('\n');
      const hasAncestorHoverReveal = (/\bopacity-0\b/.test(ancWin35) && /(?:group-hover|hover|focus-within):opacity-100/.test(ancWin35)) ||
        (/\bhidden\b/.test(ancWin35) && /(?:group-hover|hover|focus-within):(?:flex|inline-flex|block|inline-block|grid)/.test(ancWin35));
      const hasSingleItemEditGuard = PATTERNS.singleItemEditBranchRe.test(ancWin35) || PATTERNS.singleItemEditFlagRe.test(ancWin35);

      if (inMapLoop || isRepeatingItemComponent) {
        if (!hasAncestorHoverReveal && !hasSingleItemEditGuard) {
          pushHit({ startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'LOOP_REPEATED_PRIMARY_CTA', snippet: flatSnippet, fixHint: HINTS.LOOP_REPEATED_PRIMARY_CTA });
        }
      } else if (!hasAncestorHoverReveal) {
        const preCtx = lines.slice(Math.max(0, startLine - 8), startLine).join('\n');
        const condMatch = preCtx.match(/(\{[^{}\n]*(?:&&|\?)\s*\(?)\s*$/);
        const branchKey = `${earlyReturnGroupByLine[startLine - 1]}:${condMatch ? startLine - 1 : 'main'}`;
        nonLoopPrimaryCtas.push({ startLine, endLine, snippet: flatSnippet, branchKey });
      }
    }

    if ((inMapLoop || isRepeatingPerfSurface) && !isSingletonOverlayFile && !/\bfixed\b/.test(baseUtilitiesOnly) && PATTERNS.expensiveLoopEffectRe.test(baseUtilitiesOnly)) {
      pushHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'LOOP_EXPENSIVE_VISUAL_EFFECT', snippet: flatSnippet, fixHint: HINTS.LOOP_EXPENSIVE_VISUAL_EFFECT });
    }

    // Universal Optical Contrast & Compositing Engine (SURFACE_CAMOUFLAGE_CONTROL)
    if (!disabledHere) {
      const camo = checkSurfaceCamouflage(tag, baseUtilitiesOnly, expandedTag, lines, polarity, expandLineClasses, cssVars, interactiveHere);
      if (camo) {
        pushHit({ startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'SURFACE_CAMOUFLAGE_CONTROL', snippet: flatSnippet, fixHint: camo.fixHint });
      }
    }

    if (!disabledHere) {
      const hasFailing500White = /\bbg-(?:red|rose|amber|orange|yellow)-500(?![/-])\b/.test(baseUtilitiesOnly) && /\btext-white\b/.test(baseUtilitiesOnly);
      const hasDarkSunkenSemanticText = polarity === 'dark' &&
        /\btext-(?:red|rose|amber|emerald|blue|indigo)-(?:600|700|800)(?![/-])\b/.test(baseUtilitiesOnly) &&
        !/\bbg-(?:red|rose|amber|emerald|blue|indigo|white)-(?:50|100|200)\b/.test(baseUtilitiesOnly);
      if (hasFailing500White || hasDarkSunkenSemanticText) {
        const recDanger = profile.tokenRules?.recommendedSecondaryDanger || 'tinted semantic surface';
        pushHit({
          startLine, endLine, stage: 2, severity: 'high', batchable: false, rule: 'SEMANTIC_COLOR_POLARITY_CLASH', snippet: flatSnippet,
          fixHint: hasFailing500White
            ? `Solid 500 semantic fill with text-white fails WCAG 4.5:1 and glares; use project destructive token, ${recDanger}, or >=600 solid fill inside confirm modals.`
            : `Dark-shade semantic text on dark surface fails contrast; use ${recDanger}.`
        });
      }
    }

    if (/(?:InfoCircle|QuestionCircle|HelpCircle)/i.test(tagName) || /\bcursor-help\b/.test(expandedTag) || inlineInner === '?') jargonTriggerLines.push(startLine);

    const isDecorativeIcon = isPascal && isSelfClosing && !interactiveHere && !SETS.formControlTags.has(tagName);
    const isAriaHidden = /\baria-hidden=["']true["']/.test(rawTag);
    const isSingleCharSeparator = inlineInner !== null && inlineInner.length === 1 && SETS.singleCharSeparators.has(inlineInner);
    if (lowTextRe.test(expandedTag) && !disabledHere && !isDecorativeIcon && !isAriaHidden && !isSingleCharSeparator && !/\bdark:text-/.test(expandedTag)) {
      pushHit({
        startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'THEME_LOW_CONTRAST_TEXT', snippet: flatSnippet,
        fixHint: `Low text/placeholder contrast on ${polarity} surface; calibrate to ${profile.tokenRules.recommendedTertiaryText}.`
      });
    }

    if (SETS.formControlTags.has(tagName) && lowBorderRe.test(expandedTag) && !disabledHere) {
      pushHit({
        startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'THEME_LOW_CONTRAST_CONTROL_BORDER', snippet: flatSnippet,
        fixHint: `Form control border <3:1 on ${polarity} surface; calibrate to ${profile.tokenRules.recommendedControlBorder}.`
      });
    }

    if (/\bshadow-2xl\b/.test(expandedTag)) {
      const ctxText = lines.slice(Math.max(0, startLine - 6), Math.min(lines.length, endLine + 3)).join('\n');
      const isTopModalOrFloat = /role=["'](?:dialog|alertdialog)["']|\baria-modal\b|<Modal\b|<a-modal\b|<dialog\b/.test(ctxText) ||
        (/\bfixed\b/.test(expandedTag) && !/\b(?:menu|popover|tooltip|dropdown|toast)\b/i.test(expandedTag));
      pushHit({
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
        pushHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'COLLECTION_NARROW_MAX_WIDTH', snippet: flatSnippet, fixHint: HINTS.COLLECTION_NARROW_MAX_WIDTH });
      }
    }

    if ((SETS.buttonTags.has(tagName) || /\brole=["']tab["']/.test(rawTag)) && !isSelfClosing && inlineInner !== null) {
      const visibleText = inlineInner.replace(/<[^>]*>/g, '').trim();
      const hasNarrowFixedW = /\bw-(?:10|11|12|14|16|20|24|\[(?:3\d|[4-9]\d)px\])\b/.test(baseUtilitiesOnly);
      const isIconGeometry = /\b(?:aspect-square|rounded-full|h-(?:8|9|10|11|12)\s+w-(?:8|9|10|11|12)|w-(?:8|9|10|11|12)\s+h-(?:8|9|10|11|12))\b/.test(baseUtilitiesOnly);
      if (visibleText.length >= 2 && hasNarrowFixedW && !isIconGeometry) {
        pushHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: false, rule: 'FIXED_WIDTH_TEXT_CONTROL', snippet: flatSnippet, fixHint: HINTS.FIXED_WIDTH_TEXT_CONTROL });
      }
    }

    if ((SETS.readableTextTags.has(tagName) || tagName === 'span' || tagName === 'div') &&
        /\bleading-none\b/.test(baseUtilitiesOnly) && /\b(?:overflow-hidden|truncate|line-clamp-\d+)\b/.test(baseUtilitiesOnly)) {
      pushHit({ startLine, endLine, stage: 2, severity: 'low', batchable: true, rule: 'CJK_TIGHT_LINE_HEIGHT', snippet: flatSnippet, fixHint: HINTS.CJK_TIGHT_LINE_HEIGHT });
    }
  }

  const { fileHash, requiresSemanticAudit, semanticSurfaceTags, lineCapGuard } = runLineAndSurfaceProbes({
    content, lines, relPath, baseName, profile,
    fileHasResizeObserver, fileHasUrlSync, fileHasExitGuard, fileMentionsError,
    firstFormTagLine, editableFormControlCount,
    nonLoopPrimaryCtas, jargonTriggerLines, entityCandidates,
    structuralSignals, pushHit
  });

  return {
    file: relPath,
    fileHash,
    lineCount: lines.length,
    decorativeMicroBadgeCount,
    requiresSemanticAudit,
    semanticSurfaceTags,
    lineCapGuard,
    surfacePolarity: polarity,
    rawHits: hits,
    entityCandidates,
    structuralSignals,
    hotspots: coalesceHotspots(hits)
  };
}
