import { SETS } from './catalog.js';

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
    const tagRegex = /<([A-Za-z][A-Za-z0-9._:-]*)(?=[\s/>]|$)/g;
    let match;
    while ((match = tagRegex.exec(line)) !== null) {
      const col = match.index;
      const tagName = match[1];
      if (col > 0 && /[A-Za-z0-9_$]/.test(line[col - 1])) continue;

      let braceDepth = 0;
      let quote = null;
      let endLineIdx = i;
      let endCol = -1;
      const chunks = [];

      outer:
      for (let li = i; li < Math.min(totalLines, i + 45); li++) {
        const curLine = lines[li];
        const startC = li === i ? col : 0;
        for (let ci = startC; ci < curLine.length; ci++) {
          const ch = curLine[ci];
          const prevCh = ci > 0 ? curLine[ci - 1] : '';
          if (quote) {
            if (ch === quote && prevCh !== '\\') quote = null;
            continue;
          }
          if (ch === '"' || ch === "'" || ch === '`') quote = ch;
          else if (ch === '{') braceDepth += 1;
          else if (ch === '}') { if (braceDepth > 0) braceDepth -= 1; }
          else if (ch === '>' && braceDepth === 0) {
            endLineIdx = li;
            endCol = ci;
            chunks.push(curLine.slice(startC, ci + 1));
            break outer;
          }
        }
        chunks.push(curLine.slice(startC));
      }

      if (endCol === -1) continue;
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
  const darkCount = (content.match(/\bbg-(?:slate|zinc|neutral|gray|stone)-(?:800|900|950)\b|\bbg-\[#0[0-9a-fA-F]{5}\]/g) || []).length;
  const lightCount = (content.match(/\bbg-(?:white|(?:slate|zinc|neutral|gray|stone)-50)\b/g) || []).length;
  if (darkCount >= 2 && darkCount > lightCount * 1.5) return 'dark';
  if (lightCount >= 2 && lightCount > darkCount * 1.5) return 'light';
  if (fallbackPolarity === 'dark' || fallbackPolarity === 'light') return fallbackPolarity;
  return darkCount > lightCount ? 'dark' : 'light';
}

export function extractLocalClassMap(content) {
  const map = new Map();
  const constRe = /\bconst\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(["'`])([\s\S]*?)\2/g;
  let m;
  while ((m = constRe.exec(content)) !== null) {
    if (/\b(?:bg-|border-|ring-|text-|px-|py-|rounded|max-h-|backdrop-blur|transition-)/.test(m[3])) {
      map.set(m[1], m[3].replace(/\s+/g, ' '));
    }
  }
  const propRe = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*(["'`])([^"'`]*?\b(?:bg-|border-|ring-|text-)[^"'`]*?)\2/g;
  while ((m = propRe.exec(content)) !== null) {
    if (!map.has(m[1])) map.set(m[1], m[3].replace(/\s+/g, ' '));
  }
  return map;
}

export function expandTagWithClassMap(rawTag, classMap) {
  if (!classMap || classMap.size === 0 || !rawTag.includes('{')) return rawTag;
  const extras = [];
  const idRe = /\b([A-Za-z_$][A-Za-z0-9_$]*)\b/g;
  let m;
  while ((m = idRe.exec(rawTag)) !== null) {
    if (classMap.has(m[1])) extras.push(classMap.get(m[1]));
  }
  return extras.length > 0 ? `${rawTag} /* ${extras.join(' ')} */` : rawTag;
}

export function hasInlineUxIgnore(lines, startLine, rule) {
  const from = Math.max(0, startLine - 3);
  const to = Math.min(lines.length, startLine + 1);
  for (let i = from; i < to; i++) {
    const m = lines[i].match(/ux-ignore(?:-next-line)?\s*:\s*([A-Za-z0-9_,\s*-]+)/i);
    if (!m) continue;
    const tokens = m[1].split(/[\s,]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (tokens.includes('ALL') || tokens.includes('*') || tokens.includes(rule)) return true;
  }
  return false;
}

export function isTagDisabled(rawTag) {
  return /\b(?:disabled|aria-disabled|isDisabled|cursor-not-allowed|pointer-events-none)\b/.test(rawTag);
}

export function isInteractiveTag(tag) {
  if (SETS.buttonTags.has(tag.tagName) || tag.tagName === 'a' || SETS.formControlTags.has(tag.tagName)) return true;
  return /\b(?:onClick|@click|onPress|role=["'](?:button|tab|switch|option|menuitem|radio|checkbox)["']|tabIndex|tabindex)\b/.test(tag.rawTag);
}

export function isExplanatoryTitleString(val) {
  const trimmed = val.trim();
  if (trimmed.length >= 20 || /[\r\n]/.test(trimmed)) return true;
  return /[。；：！？]|(?:\.\s+\S)|(?:;\s+\S)|（[^）]+）|\([^)]+\)/.test(trimmed);
}

export function isExemptNonSemanticClick(rawTag) {
  if (/\bfixed\s+inset-0\b|\baria-hidden=["']true["']/.test(rawTag)) return true;
  const handlerMatch = rawTag.match(/(?:onClick|@click)=(?:\{([\s\S]*?)\}|["']([\s\S]*?)["'])/);
  if (handlerMatch) {
    const body = (handlerMatch[1] || handlerMatch[2] || '').trim();
    if (/stopPropagation|preventDefault/.test(body)) {
      const stripped = body
        .replace(/^\(\s*[A-Za-z0-9_$]*\s*\)\s*=>\s*/, '')
        .replace(/^[A-Za-z0-9_$]+\s*=>\s*/, '')
        .replace(/[{}();\s]/g, '')
        .replace(/[A-Za-z0-9_$]+\.(?:stopPropagation|preventDefault)/g, '');
      if (stripped.length === 0) return true;
    }
  }
  return /@click\.stop(?:\.prevent)?(?=\s|>|$)/.test(rawTag);
}

export function stripVariantPrefixedUtilities(rawTag) {
  return rawTag.replace(/(?:[A-Za-z0-9_\-\[\]=]+:)+[A-Za-z0-9_\-\[\]/.%]+/g, ' ');
}

export function extractTopLevelTitleLiteral(rawTag) {
  let quote = null;
  let braceDepth = 0;
  for (let i = 0; i < rawTag.length; i++) {
    const ch = rawTag[i];
    const prev = i > 0 ? rawTag[i - 1] : '';
    if (quote) { if (ch === quote && prev !== '\\') quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') { if (braceDepth > 0) braceDepth -= 1; }
    else if (braceDepth === 0 && /\s/.test(ch)) {
      const m = rawTag.slice(i + 1).match(/^title\s*=\s*(?:["']([^"']*)["']|\{\s*["'`]([^"'`]*)["'`]\s*\})/);
      if (m) return m[1] !== undefined ? m[1] : m[2];
    }
  }
  return null;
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

export function coalesceHotspots(rawHits) {
  if (rawHits.length === 0) return [];
  const sorted = [...rawHits].sort((a, b) => a.startLine - b.startLine || (a.rule < b.rule ? -1 : (a.rule > b.rule ? 1 : 0)));
  const merged = [];
  for (const h of sorted) {
    const last = merged[merged.length - 1];
    if (last && last.rule === h.rule && h.startLine <= last.endLine + 3) {
      last.endLine = Math.max(last.endLine, h.endLine);
      last.count += 1;
    } else {
      merged.push({
        startLine: h.startLine,
        endLine: h.endLine,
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
  return merged.map(({ startLine, endLine, ...rest }) => ({
    ...rest,
    lines: startLine === endLine ? `${startLine}` : `${startLine}-${endLine}`
  }));
}
