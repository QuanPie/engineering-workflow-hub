import { SETS } from './catalog.js';

const RESERVED_ATTR_WORDS = new Set([
  'className', 'class', 'style', 'type', 'title', 'label', 'role', 'id', 'name',
  'button', 'submit', 'reset', 'text', 'icon', 'close', 'open', 'disabled', 'default', 'true', 'false', 'null', 'undefined'
]);

export function extractLocalClassMap(content) {
  const map = new Map();
  const utilRe = /\b(?:bg-|border-|ring-|text-|px-|py-|rounded|max-h-|backdrop-blur|transition-)/;
  const constRe = /\bconst\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(["'`])([\s\S]*?)\2/g;
  let m;
  while ((m = constRe.exec(content)) !== null) {
    if (!RESERVED_ATTR_WORDS.has(m[1]) && utilRe.test(m[3])) {
      map.set(m[1], m[3].replace(/\s+/g, ' '));
    }
  }
  // Scope object dictionary entries strictly under OBJ_NAME.propKey so badge maps (e.g. { className: "bg-indigo-..." }) NEVER pollute <button className="...">!
  const objRe = /\bconst\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s*:[^=]+)?\s*=\s*\{([\s\S]{1,2400}?)\}\s*(?:as\s+const)?\s*;?/g;
  while ((m = objRe.exec(content)) !== null) {
    const objName = m[1];
    const body = m[2];
    const propRe = /(?:^|[,{\s])([A-Za-z_$][A-Za-z0-9_$]*|["'][^"']+["'])\s*:\s*(["'`])([^"'`]*?\b(?:bg-|border-|ring-|text-)[^"'`]*?)\2/g;
    let pm;
    while ((pm = propRe.exec(body)) !== null) {
      const cleanKey = pm[1].replace(/^["']|["']$/g, '');
      map.set(`${objName}.${cleanKey}`, pm[3].replace(/\s+/g, ' '));
    }
  }
  return map;
}

export function stripNestedJsxFromTagProps(rawTag) {
  if (!rawTag.includes('{')) return rawTag;
  return rawTag.replace(/<[A-Za-z][A-Za-z0-9._:-]*\b(?:[^>"'`]|"[^"]*"|'[^']*'|`[^`]*`)*?>/g, (sub, offset) => (offset === 0 ? sub : ' '))
    .replace(/<\/[A-Za-z][A-Za-z0-9._:-]*>/g, ' ');
}

function extractDynamicClassExpressions(tagText) {
  const exprs = [];
  const attrRe = /\b(?:className|class)\s*=\s*\{/g;
  let m;
  while ((m = attrRe.exec(tagText)) !== null) {
    let depth = 1;
    let quote = null;
    const start = m.index + m[0].length;
    for (let i = start; i < tagText.length; i++) {
      const ch = tagText[i];
      if (quote) {
        if (ch === '\\') { i += 1; continue; }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) { exprs.push(tagText.slice(start, i)); break; }
      }
    }
  }
  return exprs;
}

export function extractOwnClassText(rawTag, classMap) {
  const ownTag = stripNestedJsxFromTagProps(rawTag);
  const parts = [];
  const staticRe = /\b(?:className|class)\s*=\s*(["'])([\s\S]*?)\1/g;
  let sm;
  while ((sm = staticRe.exec(ownTag)) !== null) parts.push(sm[2]);
  const dynExprs = extractDynamicClassExpressions(ownTag);
  for (const ex of dynExprs) parts.push(ex);
  if (parts.length === 0) return '';
  if (!classMap || classMap.size === 0 || dynExprs.length === 0) return parts.join(' ');

  const expandedVars = [];
  const exprBlob = dynExprs.join(' ');
  const memberRe = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:\.\s*([A-Za-z_$][A-Za-z0-9_$]*)|\[\s*["']([^"']+)["']\s*\])/g;
  let mm;
  while ((mm = memberRe.exec(exprBlob)) !== null) {
    const key = `${mm[1]}.${mm[2] || mm[3]}`;
    if (classMap.has(key)) expandedVars.push(classMap.get(key));
  }
  const withoutLiterals = exprBlob.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, ' ');
  const idRe = /(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)(?!\s*[.:\[])/g;
  let im;
  while ((im = idRe.exec(withoutLiterals)) !== null) {
    if (classMap.has(im[1])) expandedVars.push(classMap.get(im[1]));
  }
  return [...expandedVars, ...parts].join(' ');
}

export function expandTagWithClassMap(rawTag, classMap) {
  const ownTag = stripNestedJsxFromTagProps(rawTag);
  if (!classMap || classMap.size === 0 || !ownTag.includes('{')) return ownTag;
  const classExprs = extractDynamicClassExpressions(ownTag);
  if (classExprs.length === 0) return ownTag;

  const extras = [];
  const exprBlob = classExprs.join(' ');
  const memberRe = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:\.\s*([A-Za-z_$][A-Za-z0-9_$]*)|\[\s*["']([^"']+)["']\s*\])/g;
  let mm;
  while ((mm = memberRe.exec(exprBlob)) !== null) {
    const key = `${mm[1]}.${mm[2] || mm[3]}`;
    if (classMap.has(key)) extras.push(classMap.get(key));
  }
  const withoutLiterals = exprBlob.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, ' ');
  const idRe = /(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)(?!\s*[.:\[])/g;
  let im;
  while ((im = idRe.exec(withoutLiterals)) !== null) {
    if (classMap.has(im[1])) extras.push(classMap.get(im[1]));
  }
  return extras.length > 0 ? `${ownTag} /* ${extras.join(' ')} */` : ownTag;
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
    if (quote) { if (ch === '\\') { i += 1; continue; } if (ch === quote) quote = null; continue; }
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

