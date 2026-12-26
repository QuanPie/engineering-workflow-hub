import { SETS } from './catalog.js';
import { isNativeEmojiOnlyText, computeSemanticHotspotAnchor } from './semantic-anchors-and-idioms.js';
import {
  extractLocalClassMap,
  stripNestedJsxFromTagProps,
  extractOwnClassText,
  expandTagWithClassMap,
  hasInlineUxIgnore,
  isTagDisabled,
  isInteractiveTag,
  isExplanatoryTitleString,
  isExemptNonSemanticClick,
  stripVariantPrefixedUtilities,
  extractTopLevelTitleLiteral
} from './jsx-class-expander.js';

export {
  extractLocalClassMap,
  stripNestedJsxFromTagProps,
  extractOwnClassText,
  expandTagWithClassMap,
  hasInlineUxIgnore,
  isTagDisabled,
  isInteractiveTag,
  isExplanatoryTitleString,
  isExemptNonSemanticClick,
  stripVariantPrefixedUtilities,
  extractTopLevelTitleLiteral
};

export function computeMapLoopLines(lines) {
  const inMap = new Array(lines.length).fill(false);
  let activeDepths = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\.map\s*\(/.test(line)) activeDepths.push(0);
    if (activeDepths.length > 0) {
      inMap[i] = true;
      let delta = 0;
      for (let c = 0; c < line.length; c++) {
        if (line[c] === '(') delta += 1;
        else if (line[c] === ')') delta -= 1;
      }
      activeDepths = activeDepths.map((d) => d + delta).filter((d) => d > 0);
    }
  }
  return inMap;
}

export function extractOpeningTags(lines, inMapLines) {
  const tags = [];
  const totalLines = lines.length;
  for (let i = 0; i < totalLines; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//')) continue;
    const tagRegex = /<([A-Za-z][A-Za-z0-9._:-]*)(?=[\s/>]|$)/g;
    let match;
    while ((match = tagRegex.exec(line)) !== null) {
      const col = match.index;
      const tagName = match[1];
      if (col > 0 && /[A-Za-z0-9_$]/.test(line[col - 1])) continue;
      const lineCommentCol = line.indexOf('//');
      if (lineCommentCol !== -1 && lineCommentCol < col && !/["'`]/.test(line.slice(0, col))) continue;

      let braceDepth = 0;
      let quote = null;
      let inBlockComment = false;
      let endLineIdx = i;
      let endCol = -1;
      let aborted = false;
      const chunks = [];

      outer:
      for (let li = i; li < Math.min(totalLines, i + 45); li++) {
        const curLine = lines[li];
        const startC = li === i ? col : 0;
        for (let ci = startC; ci < curLine.length; ci++) {
          const ch = curLine[ci];
          const nextCh = ci + 1 < curLine.length ? curLine[ci + 1] : '';
          if (inBlockComment) {
            if (ch === '*' && nextCh === '/') { inBlockComment = false; ci += 1; }
            continue;
          }
          if (quote) {
            if (ch === '\\') { ci += 1; continue; }
            if (ch === quote) quote = null;
            continue;
          }
          if (ch === '/' && nextCh === '/') break;
          if (ch === '/' && nextCh === '*') { inBlockComment = true; ci += 1; continue; }
          if (ch === '"' || ch === "'" || ch === '`') quote = ch;
          else if (ch === '{') braceDepth += 1;
          else if (ch === '}') { if (braceDepth > 0) braceDepth -= 1; }
          else if (ch === '<' && braceDepth === 0 && !(li === i && ci === col)) {
            aborted = true;
            break outer;
          } else if (ch === '>' && braceDepth === 0) {
            endLineIdx = li;
            endCol = ci;
            chunks.push(curLine.slice(startC, ci + 1));
            break outer;
          }
        }
        if (quote === '"' || quote === "'") quote = null;
        chunks.push(curLine.slice(startC));
      }

      if (aborted || endCol === -1) continue;
      const rawTag = chunks.join('\n');
      const isSelfClosing = /\/\s*>$/.test(rawTag);
      const isPascal = /^[A-Z]/.test(tagName);
      let inlineInner = null;
      if (!isSelfClosing && endLineIdx === i) {
        const afterTag = lines[i].slice(endCol + 1);
        const closeIdx = afterTag.indexOf(`</${tagName}>`);
        if (closeIdx !== -1) inlineInner = afterTag.slice(0, closeIdx).trim();
      }
      tags.push({
        tagName,
        isPascal,
        isSelfClosing,
        startLine: i + 1,
        startCol: col,
        endLine: endLineIdx + 1,
        rawTag,
        inlineInner,
        inMapLoop: Boolean(inMapLines[i])
      });
    }
  }
  return tags;
}

export function inferFilePolarity(content, fallbackPolarity) {
  // Strip dark:*, hover:*, focus:* variant prefixes FIRST so dark:bg-slate-900 / dark:text-slate-100 NEVER misclassify Daytime/Dual files as dark!
  const unprefixed = stripVariantPrefixedUtilities(content);
  const hasDarkVariants = /\bdark:(?:bg|text|border|ring)-/.test(content);
  const darkSurfaceHits = (unprefixed.match(/<(?:div|section|main|article|aside|header|nav|form)\b[^>]*(?:\bbg-(?:black|(?:slate|zinc|neutral|gray|stone)-(?:800|900|950))\b|\b(?:from|to|via)-(?:black|(?:slate|zinc|neutral|gray)-(?:900|950))\b|\bbg-\[#0[0-9a-fA-F]{5}\])/g) || []).length;
  const darkGlassOrLightTextHits = (unprefixed.match(/\bbg-white\/(?:5|10|15|20)\b|\bborder-white\/(?:10|15|20|25)\b|\btext-(?:slate|zinc|neutral|gray)-(?:100|200)(?![/-])\b/g) || []).length;
  const opaqueLightContainerHits = (unprefixed.match(/<(?:div|section|main|article|aside|header|nav|form)\b[^>]*\bbg-(?:white|(?:slate|zinc|neutral|gray|stone)-(?:50|100))(?![/-])\b/g) || []).length;

  // In Tailwind dark:* files, unprefixed base utilities ARE Daytime/Light Mode unless an explicit unprefixed dark shell wraps the file
  if (hasDarkVariants && darkSurfaceHits === 0) return 'light';
  if (fallbackPolarity === 'dark') {
    if (opaqueLightContainerHits >= 2 && darkSurfaceHits === 0 && darkGlassOrLightTextHits === 0) return 'light';
    return 'dark';
  }
  if (opaqueLightContainerHits === 0 && (darkSurfaceHits >= 1 || (!hasDarkVariants && fallbackPolarity !== 'dual' && darkGlassOrLightTextHits >= 2))) return 'dark';
  if (darkSurfaceHits >= 2 && darkSurfaceHits > opaqueLightContainerHits * 1.5) return 'dark';
  if (opaqueLightContainerHits >= 1 && opaqueLightContainerHits >= darkSurfaceHits) return 'light';
  if (fallbackPolarity === 'light' || fallbackPolarity === 'dual') return 'light';
  return (darkSurfaceHits + darkGlassOrLightTextHits) > opaqueLightContainerHits ? 'dark' : 'light';
}

export function isUnconditionalSolidPrimaryButton(rawTag) {
  if (/\brole=["'](?:tab|radio|menuitemradio|option|checkbox|switch)["']|\baria-(?:selected|pressed|checked)=/.test(rawTag)) return false;
  const baseOnly = stripVariantPrefixedUtilities(rawTag);
  const isTinyCheckbox = /\b(?:size-(?:3|3\.5|4|5)|w-(?:3|3\.5|4|5)\b[\s\S]{0,30}\bh-(?:3|3\.5|4|5)|h-(?:3|3\.5|4|5)\b[\s\S]{0,30}\bw-(?:3|3\.5|4|5))\b/.test(baseOnly);
  if (isTinyCheckbox) return false;

  const isComponentSolid = /\btype=["']primary["']|\bvariant=["'](?:primary|solid|destructive|danger)["']/.test(rawTag);
  const hasOpaqueSolidAccent = /\bbg-(?:indigo|blue|violet|purple|emerald|teal|rose|red|amber|sky|cyan)-(?:500|600|700)(?![/-])\b/.test(baseOnly) && !/\bbg-opacity-/.test(baseOnly);
  if (!isComponentSolid && !hasOpaqueSolidAccent) return false;

  if (/\bopacity-0\b/.test(baseOnly) && /(?:group-hover|hover|focus-within):opacity-100/.test(rawTag)) return false;
  return !(/\?[\s\S]*?(?:\bbg-|\bvariant=|\btype=)[\s\S]*?:/.test(rawTag) || /\?[\s\S]*?:[\s\S]*?\bbg-/.test(rawTag));
}

export function coalesceHotspots(rawHits, lines = []) {
  if (rawHits.length === 0) return [];
  const sorted = [...rawHits].sort((a, b) => a.startLine - b.startLine || (a.rule < b.rule ? -1 : (a.rule > b.rule ? 1 : 0)));
  const merged = [];
  for (const h of sorted) {
    const last = merged[merged.length - 1];
    if (last && last.rule === h.rule && (last.tagName || '') === (h.tagName || '') && h.startLine <= last.endLine + 3) {
      last.endLine = Math.max(last.endLine, h.endLine);
      last.count += 1;
    } else {
      merged.push({
        startLine: h.startLine,
        endLine: h.endLine,
        tagName: h.tagName || '',
        count: 1,
        stage: h.stage,
        severity: h.severity || 'medium',
        batchable: Boolean(h.batchable),
        rule: h.rule,
        snippet: h.snippet,
        fixHint: h.fixHint
      });
    }
  }
  return merged.map(({ startLine, endLine, tagName: _tn, ...rest }) => ({
    ...rest,
    anchor: computeSemanticHotspotAnchor(rest.rule, lines, startLine, rest.snippet),
    lines: startLine === endLine ? `${startLine}` : `${startLine}-${endLine}`
  }));
}

export function classifyTextContrastTarget(tag, lines, branchClasses) {
  const { tagName, isPascal, isSelfClosing, startLine, endLine, rawTag, inlineInner } = tag;
  if (/\baria-hidden=["']true["']|\brole=["'](?:presentation|none)["']|\bsr-only\b|\bbg-clip-text\b/.test(`${rawTag} ${branchClasses}`)) {
    return { exempt: true };
  }
  if (inlineInner !== null && ((inlineInner.length === 1 && SETS.singleCharSeparators.has(inlineInner)) || isNativeEmojiOnlyText(inlineInner))) {
    return { exempt: true };
  }
  const interactive = isInteractiveTag(tag);
  const isIconEl = /^(?:svg|path|circle|rect|line|polyline|polygon|g|use)$/i.test(tagName) ||
    (tagName === 'i' && /\b(?:anticon|icon|ri-|fa-|bi-|lucide|ph-|tabler-)\b/i.test(branchClasses)) ||
    (isPascal && !SETS.formControlTags.has(tagName) && !SETS.readableTextTags.has(tagName) && !SETS.semanticBadgeTags.has(tagName) &&
      ((isSelfClosing && !interactive) || /(?:Icon|Outlined|Filled|TwoTone|Glyph|Spinner)$/i.test(tagName)));
  if (isIconEl && !interactive) return { exempt: true };

  const innerWin = !isSelfClosing ? lines.slice(startLine - 1, Math.min(lines.length, endLine + 3)).join(' ') : '';
  const innerTxt = innerWin.replace(/^[^>]*>/, '').replace(/<\/[A-Za-z0-9._:-]+>[\s\S]*$/, '').replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').trim();
  if (innerTxt && isNativeEmojiOnlyText(innerTxt)) return { exempt: true };
  const isIconOnlyCtrl = (SETS.buttonTags.has(tagName) || tagName === 'a' || tagName === 'span') && innerTxt.length === 0 && /<(?:svg|[A-Z][A-Za-z0-9_]*)|\banticon\b/.test(innerWin);
  const isLargeText = /^h[1-3]$/.test(tagName) || /\btext-(?:2xl|3xl|4xl|5xl)\b/.test(branchClasses) || (/\btext-(?:lg|xl)\b/.test(branchClasses) && /\bfont-(?:semibold|bold)\b/.test(branchClasses));
  const nonText3to1 = isIconEl || isIconOnlyCtrl || isLargeText;
  return {
    exempt: false,
    minRatio: nonText3to1 ? 3.0 : 4.5,
    kindLabel: nonText3to1 ? 'icon/large-text (<3.0:1 WCAG 1.4.11)' : 'text (<4.5:1 WCAG 1.4.3)',
    hasVisibleInlineText: Boolean((inlineInner && inlineInner.replace(/<[^>]+>/g, '').trim().length > 0) || innerTxt.length > 0)
  };
}
