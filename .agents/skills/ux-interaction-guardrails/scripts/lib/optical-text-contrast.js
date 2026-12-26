/**
 * UX Interaction Guardrails: Alpha-composited foreground text, placeholder, and form-border optical contrast evaluator.
 */
import { CATALOG, SETS } from './catalog.js';
import { stripVariantPrefixedUtilities } from './jsx-class-expander.js';
import { classifyTextContrastTarget } from './jsx-parser.js';
import { splitThemePolarityBranches } from './region-and-custom-rules.js';
import {
  compositeRgba,
  relativeLuminance,
  contrastRatio,
  extractColorToken,
  extractGradientSurface,
  hasUnresolvableBackgroundSignal
} from './tailwind-palette-tokens.js';
import { resolveParentSurfaceAndContext, extractStyleBranches } from './color-contrast.js';

function buildTextContrastAdvice(fgTok, bgTok, surfaceIsDark, ratioStr, minRatio, isPlaceholder, isDual) {
  if (!surfaceIsDark) {
    if (fgTok.family === 'white' && bgTok && !bgTok.isNeutral) {
      return `White text on ${bgTok.label} achieves only ${ratioStr}:1 (<${minRatio}:1) in Daytime mode; deepen solid fill to -600/-700 (e.g. bg-indigo-600, bg-blue-600, bg-emerald-700, bg-red-600) or use dark text (text-amber-950 on amber-400/500).`;
    }
    if (!fgTok.isNeutral && fgTok.family) {
      return `Daytime light surface + ${fgTok.label} achieves only ${ratioStr}:1 (<${minRatio}:1); use deep -700/-800 accent text on -50/-100 tint (e.g. bg-${fgTok.family}-50 text-${fgTok.family}-700 border-${fgTok.family}-200${isDual ? ` dark:bg-${fgTok.family}-500/15 dark:text-${fgTok.family}-200` : ''}) -- NEVER pastel -200..-500 text on light surfaces.`;
    }
    if (isPlaceholder) {
      return `Daytime placeholder (${fgTok.label}) achieves only ${ratioStr}:1 (<4.5:1); raise to placeholder:text-slate-500${isDual ? ' dark:placeholder:text-slate-400' : ''}.`;
    }
    return `Daytime light surface + ${fgTok.label} achieves only ${ratioStr}:1 (<${minRatio}:1); use crisp text-slate-900 (primary, 15.4:1), text-slate-700 (secondary, 10.0:1), or text-slate-600 (muted helper, >=6.4:1)${isDual ? ' paired with dark:text-slate-100 / dark:text-slate-300 / dark:text-slate-400' : ''} -- NEVER washed-out text-slate-100..400 or low-alpha gray.`;
  }
  if (!fgTok.isNeutral && fgTok.family) {
    return `Dark surface + ${fgTok.label} achieves only ${ratioStr}:1 (<${minRatio}:1); step up to text-${fgTok.family}-200/300 on dark tinted surface${isDual ? ` paired with Daytime text-${fgTok.family}-700` : ''}.`;
  }
  return `Dark surface + ${fgTok.label} achieves only ${ratioStr}:1 (<${minRatio}:1); raise to text-slate-100/200 (body) or text-slate-300/400 (helper >=6.9:1)${isDual ? ' paired with Daytime text-slate-900 / text-slate-600 (NEVER middle-gray text-slate-500 alone!)' : ''}.`;
}

export function evaluateOpticalTextAndControlBorders({
  tag, ownClasses, lines, polarity, expandLineClasses, cssVars, forceDual = false
}) {
  if (!ownClasses) return { textFailure: null, borderFailure: null };
  if (/\b(?:absolute|fixed)\b/.test(stripVariantPrefixedUtilities(ownClasses))) {
    return { textFailure: null, borderFailure: null };
  }

  const cfg = CATALOG.opticalContrast;
  const isFormControl = SETS.formControlTags.has(tag.tagName);
  const isLeafButtonOrBadge = SETS.buttonTags.has(tag.tagName) || SETS.semanticBadgeTags.has(tag.tagName);
  const polSlices = splitThemePolarityBranches(ownClasses, polarity, forceDual);
  const isDual = polSlices.length > 1;

  let worstTextFailure = null;
  let worstBorderFailure = null;

  let degradedRequiresDom = false;
  for (const pSlice of polSlices) {
    const targetInfo = classifyTextContrastTarget(tag, lines, pSlice.text);
    const { parentRgb, inheritedTextRgb, insideFloatingOrCoverOverlay, hasUnresolvableAncestorBg } = resolveParentSurfaceAndContext(
      lines, tag.startLine, pSlice.polarity, expandLineClasses, cssVars, tag.startCol || 0
    );
    if (insideFloatingOrCoverOverlay) continue;
    if (hasUnresolvableAncestorBg || hasUnresolvableBackgroundSignal(tag.rawTag, pSlice.text, pSlice.polarity, cssVars)) {
      degradedRequiresDom = true;
      continue;
    }

    for (const br of extractStyleBranches(pSlice.text)) {
      const ownGrad = extractGradientSurface(br, pSlice.polarity, cssVars);
      const ownBg = /\bbg-transparent\b/.test(br) ? null : (ownGrad || extractColorToken(br, 'bg', pSlice.polarity, cssVars));
      const candidateSurfaces = (ownGrad && Array.isArray(ownGrad.stopRgbas) && ownGrad.stopRgbas.length > 0)
        ? ownGrad.stopRgbas.map((rgba) => compositeRgba(rgba, parentRgb))
        : [ownBg ? compositeRgba(ownBg.rgba, parentRgb) : parentRgb];
      const surfaceRgb = candidateSurfaces[0];
      const surfaceIsDark = relativeLuminance(surfaceRgb) <= 0.175;

      if (!targetInfo.exempt) {
        const fgTok = extractColorToken(br, 'text', pSlice.polarity, cssVars);
        if (fgTok) {
          const ratio = Math.min(...candidateSurfaces.map((sRgb) => contrastRatio(compositeRgba(fgTok.rgba, sRgb), sRgb)));
          const isSolid600BtnWhite = isLeafButtonOrBadge && fgTok.family === 'white' && ownBg && !ownBg.isNeutral && ownBg.alpha >= 0.9 && ownBg.shade >= 600;
          const effMin = isSolid600BtnWhite ? Math.min(targetInfo.minRatio, 3.65) : targetInfo.minRatio;
          if (ratio < effMin && (!worstTextFailure || ratio < worstTextFailure.ratio)) {
            const ratioStr = ratio.toFixed(2);
            worstTextFailure = {
              ratio,
              fixHint: buildTextContrastAdvice(fgTok, ownBg, surfaceIsDark, ratioStr, targetInfo.minRatio, false, isDual)
            };
          }
        } else if (ownBg && isLeafButtonOrBadge && targetInfo.hasVisibleInlineText) {
          const inhRatio = contrastRatio(inheritedTextRgb, surfaceRgb);
          if (inhRatio < 3.0 && (!worstTextFailure || inhRatio < worstTextFailure.ratio)) {
            worstTextFailure = {
              ratio: inhRatio,
              fixHint: `${ownBg.label} inverts surface polarity without setting foreground text color (inherited text achieves ${inhRatio.toFixed(2)}:1); add explicit ${surfaceIsDark ? 'text-white / text-slate-100' : 'text-slate-900'}.`
            };
          }
        }

        if (isFormControl && pSlice.placeholderText) {
          const phTok = extractColorToken(pSlice.placeholderText, 'text', pSlice.polarity, cssVars);
          if (phTok) {
            const phRatio = contrastRatio(compositeRgba(phTok.rgba, surfaceRgb), surfaceRgb);
            if (phRatio < 4.5 && (!worstTextFailure || phRatio < worstTextFailure.ratio)) {
              worstTextFailure = {
                ratio: phRatio,
                fixHint: buildTextContrastAdvice({ ...phTok, label: `placeholder:${phTok.label}` }, ownBg, surfaceIsDark, phRatio.toFixed(2), 4.5, true, isDual)
              };
            }
          }
        }
      }

      if (isFormControl) {
        const bTok = extractColorToken(br, 'border', pSlice.polarity, cssVars) || extractColorToken(br, 'ring', pSlice.polarity, cssVars);
        if (bTok) {
          const parentIsDark = relativeLuminance(parentRgb) <= cfg.darkSurfaceMaxLuminance;
          const bRatio = contrastRatio(compositeRgba(bTok.rgba, parentRgb), parentRgb);
          const minBorder = parentIsDark ? 2.35 : (cfg.lightInputMinBorderRatio || 2.20);
          if (bRatio < minBorder && (!worstBorderFailure || bRatio < worstBorderFailure.ratio)) {
            worstBorderFailure = {
              ratio: bRatio,
              fixHint: parentIsDark
                ? `Form control border (${bTok.label}, ${bRatio.toFixed(2)}:1) <3:1 on dark surface; use border-slate-500 / border-slate-600${isDual ? ' paired with Daytime border-slate-400' : ''}.`
                : `Daytime form control border (${bTok.label}, ${bRatio.toFixed(2)}:1) is too faint on light surface; raise to border-slate-400 (2.59:1) or border-slate-500 (4.76:1, WCAG 1.4.11 >=3:1)${isDual ? ' paired with dark:border-slate-600' : ''}.`
            };
          }
        }
      }
    }
  }

  return { textFailure: worstTextFailure, borderFailure: worstBorderFailure, degradedRequiresDom };
}
