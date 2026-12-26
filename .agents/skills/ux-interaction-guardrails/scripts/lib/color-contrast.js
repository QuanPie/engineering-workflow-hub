import { CATALOG, SETS } from './catalog.js';
import { stripVariantPrefixedUtilities } from './jsx-class-expander.js';
import { splitThemePolarityBranches, projectBranchForPolarity } from './region-and-custom-rules.js';
import {
  hexToRgb,
  loadProjectCssVarColors,
  compositeRgba,
  relativeLuminance,
  perceptualLStar,
  contrastRatio,
  extractColorToken,
  extractGradientSurface,
  hasUnresolvableBackgroundSignal
} from './tailwind-palette-tokens.js';

export {
  hexToRgb,
  loadProjectCssVarColors,
  compositeRgba,
  relativeLuminance,
  perceptualLStar,
  contrastRatio,
  extractColorToken,
  extractGradientSurface,
  hasUnresolvableBackgroundSignal
};

const STACK_CONTAINER_NAMES = new Set([
  'div', 'article', 'section', 'aside', 'main', 'nav', 'header', 'footer',
  'form', 'li', 'td', 'th', 'ul', 'ol', 'span', 'a', 'button', 'Card', 'a-card', 'Modal', 'Drawer', 'Tag', 'Badge', 'Chip', 'Alert'
]);

export function resolveParentSurfaceAndContext(lines, startLine, polarity, expandClassText, cssVars, startCol = 0) {
  const defaultBg = polarity === 'dark' ? [15, 23, 42] : [255, 255, 255];
  const defaultText = polarity === 'dark' ? [241, 245, 249] : [15, 23, 42];
  const stack = [];
  const scanFrom = Math.max(0, startLine - 160);
  for (let li = scanFrom; li <= startLine - 1; li++) {
    const line = li === startLine - 1 ? (lines[li] || '').slice(0, startCol) : lines[li];
    if (!line.includes('<')) continue;
    const withoutSelfClosing = line.replace(/<[A-Za-z][A-Za-z0-9._:-]*\b(?:[^>"'`]|"[^"]*"|'[^']*'|`[^`]*`)*?\/>/g, ' ');
    for (const ev of withoutSelfClosing.matchAll(/<(\/?)([A-Za-z][A-Za-z0-9._:-]*)\b/g)) {
      const isClose = ev[1] === '/';
      const tName = ev[2];
      if (!STACK_CONTAINER_NAMES.has(tName)) continue;
      if (isClose) {
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s].tagName === tName) { stack.splice(s, 1); break; }
        }
      } else {
        let tagChunk = '', bDepth = 0, qCh = null, closed = false;
        for (let k = li; k <= Math.min(startLine - 1, li + 8) && !closed; k++) {
          const src = k === li ? withoutSelfClosing.slice(ev.index) : lines[k];
          for (let ci = 0; ci < src.length; ci++) {
            const c = src[ci];
            if (qCh) { if (c === '\\') ci += 1; else if (c === qCh) qCh = null; continue; }
            if (c === '"' || c === "'" || c === '`') qCh = c;
            else if (c === '{') bDepth += 1;
            else if (c === '}' && bDepth > 0) bDepth -= 1;
            else if (c === '>' && bDepth === 0) { tagChunk += (tagChunk ? ' ' : '') + src.slice(0, ci + 1); closed = true; break; }
          }
          if (!closed) { if (qCh === '"' || qCh === "'") qCh = null; tagChunk += (tagChunk ? ' ' : '') + src; }
        }
        if (closed && !/\/\s*>$/.test(tagChunk)) stack.push({ tagName: tName, lineIdx: li, rawLine: tagChunk });
      }
    }
  }

  let currentBg = defaultBg;
  let inheritedTextRgb = defaultText;
  let insideFloatingOrCoverOverlay = false;
  let hasUnresolvableAncestorBg = false;
  for (const anc of stack) {
    const rawExpanded = expandClassText(anc.rawLine, true);
    const branchText = projectBranchForPolarity(rawExpanded, polarity).text;
    if (startLine - anc.lineIdx <= 30 && (/\b(?:absolute|fixed)\b/.test(branchText) || /\bbg-\[url\(|backgroundImage/.test(anc.rawLine)) && !/role=["'](?:dialog|alertdialog)["']/.test(anc.rawLine)) {
      const ctxWin = lines.slice(Math.max(0, anc.lineIdx - 10), Math.min(lines.length, startLine + 4)).join('\n');
      if (!/role=["'](?:dialog|alertdialog)["']/.test(ctxWin) || /<(?:img|Image|video|picture)\b/i.test(ctxWin)) {
        insideFloatingOrCoverOverlay = true;
      }
    }
    const bgTok = extractColorToken(branchText, 'bg', polarity, cssVars) || extractGradientSurface(branchText, polarity, cssVars);
    if (bgTok && (bgTok.rgba[3] ?? 1) >= 0.12) {
      currentBg = compositeRgba(bgTok.rgba, currentBg);
    } else if (/\b(?:from|via)-black(?:\/(?:[7-9]\d|100))?\b/.test(branchText)) {
      currentBg = [0, 0, 0];
    } else if (hasUnresolvableBackgroundSignal(anc.rawLine, branchText, polarity, cssVars)) {
      hasUnresolvableAncestorBg = true;
    }
    const txtTok = extractColorToken(branchText, 'text', polarity, cssVars);
    if (txtTok) inheritedTextRgb = compositeRgba(txtTok.rgba, currentBg);
  }
  return { parentRgb: currentBg, inheritedTextRgb, insideFloatingOrCoverOverlay, hasUnresolvableAncestorBg };
}

export function extractStyleBranches(expandedTag) {
  if (!expandedTag.includes('?')) return [stripVariantPrefixedUtilities(expandedTag)];
  const literalSegments = [];
  let unconditionalBase = expandedTag;
  const ternaryRe = /\?\s*(["'`])([^"'`]*?)\1\s*:\s*(["'`])([^"'`]*?)\3/g;
  let m;
  while ((m = ternaryRe.exec(expandedTag)) !== null) {
    literalSegments.push([m[2], m[4]]);
    unconditionalBase = unconditionalBase.replace(m[0], ' ');
  }
  const cleanBase = stripVariantPrefixedUtilities(unconditionalBase);
  if (literalSegments.length === 0) return [stripVariantPrefixedUtilities(expandedTag)];
  const branches = [];
  for (const [brA, brB] of literalSegments) {
    branches.push(`${cleanBase} ${stripVariantPrefixedUtilities(brA)}`);
    branches.push(`${cleanBase} ${stripVariantPrefixedUtilities(brB)}`);
  }
  return branches;
}

function evaluateSingleBranch(branchUtils, parentRgb, parentIsDark, polarity, cssVars, isInteractive, isFormControl) {
  if (/\b(?:disabled|cursor-not-allowed|opacity-40|opacity-50|bg-transparent)\b/.test(branchUtils)) return null;

  const bgTok = extractColorToken(branchUtils, 'bg', polarity, cssVars) || extractGradientSurface(branchUtils, polarity, cssVars);
  let borderRatio = 1.0, borderLabel = 'none';
  const hasBorderOrRing = /\bborder(?:-(?:[trblxy]|[0248]))?\b|\bborder-[a-z#\[]|\bring(?:-[124])?\b|\bring-[a-z#\[]/.test(branchUtils);
  if (hasBorderOrRing) {
    const bTok = extractColorToken(branchUtils, 'border', polarity, cssVars);
    if (bTok) { borderRatio = contrastRatio(compositeRgba(bTok.rgba, parentRgb), parentRgb); borderLabel = bTok.label; }
    const rTok = extractColorToken(branchUtils, 'ring', polarity, cssVars);
    if (rTok) {
      const rRatio = contrastRatio(compositeRgba(rTok.rgba, parentRgb), parentRgb);
      if (rRatio > borderRatio) { borderRatio = rRatio; borderLabel = rTok.label; }
    }
  }
  if (!bgTok) return null;

  const cfg = CATALOG.opticalContrast;
  const fillRgb = compositeRgba(bgTok.rgba, parentRgb);
  const fillRatio = contrastRatio(fillRgb, parentRgb);
  const deltaL = perceptualLStar(fillRgb) - perceptualLStar(parentRgb);

  if (!isInteractive) {
    if (fillRatio < cfg.badgeMinFillRatio && borderRatio < cfg.badgeMinBorderRatio) {
      return { fillRatio, borderRatio, bgLabel: bgTok.label, borderLabel };
    }
    return null;
  }

  // Daytime / Light parent surface (!parentIsDark):
  if (!parentIsDark) {
    const hasLightTabBar = /\bborder-[btlr]-[24]\b/.test(branchUtils) && borderRatio >= 2.2;
    if (hasLightTabBar) return null;
    if (isFormControl) {
      if (borderRatio < (cfg.lightInputMinBorderRatio || 2.20) && fillRatio < 1.25) {
        return { fillRatio, borderRatio, bgLabel: bgTok.label, borderLabel, isLightInput: true };
      }
      return null;
    }
    const passesLightFill = fillRatio >= cfg.lightControlMinFillRatio && Math.abs(deltaL) >= (cfg.lightControlMinDeltaLStar || 7.5);
    if (!passesLightFill && borderRatio < cfg.lightControlMinBorderRatio) {
      return { fillRatio, borderRatio, bgLabel: bgTok.label, borderLabel };
    }
    return null;
  }

  if (isFormControl) {
    if (fillRatio < cfg.darkButtonMinFillRatio && borderRatio < cfg.darkControlMinBorderRatio) {
      return { fillRatio, borderRatio, bgLabel: bgTok.label, borderLabel };
    }
    return null;
  }

  const hasSingleSideIndicator = /\bborder-[btlr]-[24]\b/.test(branchUtils) && borderRatio >= 2.35;
  const passesStrongFill = (fillRatio >= cfg.darkButtonMinFillRatio && Math.abs(deltaL) >= cfg.darkButtonMinDeltaLStar) ||
    (fillRatio >= 1.33 && Math.abs(deltaL) >= 12.0 && borderRatio >= 2.1);
  const passesNeutralStepWithCrispBorder = bgTok.isNeutral && bgTok.alpha >= 0.85 && deltaL >= cfg.darkNeutralStepMinDeltaLStar && borderRatio >= cfg.darkControlMinBorderRatio;
  const isWhiteGlassControl = bgTok.label.startsWith('bg-white/') && (bgTok.alpha >= 0.15 || (bgTok.alpha >= 0.10 && borderRatio >= 1.65));

  if (!hasSingleSideIndicator && !passesStrongFill && !passesNeutralStepWithCrispBorder && !isWhiteGlassControl) {
    return { fillRatio, borderRatio, deltaL, bgLabel: bgTok.label, borderLabel };
  }
  return null;
}

export function checkSurfaceCamouflage(tag, _expandedBaseUtils, expandedTag, lines, polarity, expandClassText, cssVars, isInteractive, forceDual = false) {
  const isSemanticBadge = SETS.semanticBadgeTags.has(tag.tagName);
  if (!isInteractive && !isSemanticBadge) return null;
  if (/\brole=["'](?:dialog|alertdialog|tablist)["']|\baria-modal=["']true["']/.test(expandedTag)) return null;
  if (/\b(?:absolute|fixed)\b/.test(stripVariantPrefixedUtilities(expandedTag))) return null;

  const closeToken = `</${tag.tagName}>`;
  let innerText = '';
  for (let li = tag.startLine - 1; li < Math.min(lines.length, tag.endLine + 7); li++) {
    const ln = lines[li];
    const closePos = ln.indexOf(closeToken);
    if (closePos !== -1) { innerText += ln.slice(0, closePos + closeToken.length); break; }
    innerText += ln + '\n';
    if (tag.isSelfClosing) break;
  }
  if (/<(?:img|Image|video|picture)\b|\bobject-cover\b/i.test(innerText)) return null;

  const cfg = CATALOG.opticalContrast;
  const isFormControl = SETS.formControlTags.has(tag.tagName);
  const polaritySlices = splitThemePolarityBranches(expandedTag, polarity, forceDual);
  let worstFailure = null, worstPolarityIsDark = polarity === 'dark';
  for (const pSlice of polaritySlices) {
    const { parentRgb, insideFloatingOrCoverOverlay, hasUnresolvableAncestorBg } = resolveParentSurfaceAndContext(lines, tag.startLine, pSlice.polarity, expandClassText, cssVars, tag.startCol || 0);
    if (insideFloatingOrCoverOverlay || hasUnresolvableAncestorBg || hasUnresolvableBackgroundSignal(tag.rawTag, pSlice.text, pSlice.polarity, cssVars)) return null;
    const parentIsDark = relativeLuminance(parentRgb) <= cfg.darkSurfaceMaxLuminance;
    for (const br of extractStyleBranches(pSlice.text)) {
      const res = evaluateSingleBranch(br, parentRgb, parentIsDark, pSlice.polarity, cssVars, isInteractive, isFormControl);
      if (res && (!worstFailure || res.fillRatio < worstFailure.fillRatio)) {
        worstFailure = res;
        worstPolarityIsDark = parentIsDark;
      }
    }
  }

  if (worstFailure) {
    const fStr = worstFailure.fillRatio.toFixed(2), bStr = worstFailure.borderRatio.toFixed(2);
    const kind = isFormControl ? 'Form input' : (isInteractive ? 'Interactive control' : 'Badge');
    const advice = worstPolarityIsDark
      ? (isInteractive
          ? 'elevate filled button to >= 1.55:1 fill contrast (e.g. bg-slate-700 hover:bg-slate-600 text-slate-100, bg-indigo-500/50 border-indigo-400/60, or bg-slate-800 + border-slate-500|600)'
          : 'step up dark badge surface or add >= /30 visible border')
      : (worstFailure.isLightInput
          ? 'Daytime input border is washed out; use crisp border-slate-400 (2.59:1) or border-slate-500 (4.76:1) with bg-white text-slate-900 (dual-theme: border-slate-400 dark:border-slate-600)'
          : 'Daytime control blends into light surface; use bg-white text-slate-800 border border-slate-300|400 shadow-xs, bg-slate-200/80 text-slate-900 border border-slate-300, or solid -600 accent fill with text-white');
    return {
      fillRatio: Number(fStr),
      borderRatio: Number(bStr),
      fixHint: `${kind} (${worstFailure.bgLabel}, border=${worstFailure.borderLabel}) blends into ${worstPolarityIsDark ? 'dark' : 'daytime light'} surface (fill=${fStr}:1, border=${bStr}:1); ${advice}.`
    };
  }
  return null;
}

export function classifyOpticalCoverageForControl(tag, expandedTag, polarity, cssVars, camoFailure, rawTag = '') {
  if (camoFailure) return 'evaluated-fail';
  const src = `${expandedTag} ${rawTag}`;
  const baseNoVariants = stripVariantPrefixedUtilities(expandedTag);
  if (/\b(?:absolute|fixed|bg-transparent)\b/.test(baseNoVariants)) return 'exempt-ghost-or-media';
  if (/^(?:Button|a-button|el-button)$/.test(tag.tagName) && !/\bbg-/.test(baseNoVariants) && !/\bstyle=\{\{[^}]*?background/.test(src)) {
    return (/\btype=["'](?:text|link)["']|\bghost\b/.test(src)) ? 'exempt-ghost-or-media' : 'evaluated-pass';
  }
  if (/\btoken\.color(?:Primary|Error|Success|Warning|Info|Link|Text(?!Quaternary|Disabled|Tertiary)|Bg(?:Elevated|Container|Layout|Spotlight)|Fill(?:$|Secondary)|Border(?:$|Secondary))[A-Za-z]*\b|\btype=["']danger["']|\bstatus=["'](?:error|warning|success)["']/.test(src)) return 'evaluated-pass';
  if (/\bvar\(--[A-Za-z0-9_-]+\)|\bstyle=\{\{[^}]*?(?:background|border|color)|\btoken\.color|\buseToken\b|\bbg-\$\{/.test(src)) {
    return extractColorToken(baseNoVariants, 'bg', polarity, cssVars) ? 'evaluated-pass' : 'unresolvable-runtime-or-cssvar';
  }
  return extractColorToken(baseNoVariants, 'bg', polarity, cssVars) ? 'evaluated-pass' : 'exempt-ghost-or-media';
}
