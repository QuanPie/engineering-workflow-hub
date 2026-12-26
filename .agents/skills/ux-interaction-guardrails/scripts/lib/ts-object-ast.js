/**
 * Zero-eval Unicode/CJK-aware JS/TS Object Literal Lexer, Recursive AST Parser & Key Extractor (Layer 1 leaf).
 */
import fs from 'node:fs';

const UNICODE_IDENT_START_RE = /[\p{ID_Start}$_]/u;
const UNICODE_IDENT_PART_RE = /[\p{ID_Continue}$]/u;

function decodeStringToken(src, startIdx) {
  const quote = src[startIdx];
  let i = startIdx + 1, val = '';
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      const nxt = src[i + 1] || '';
      if (nxt === 'n') { val += '\n'; i += 2; }
      else if (nxt === 'r') { val += '\r'; i += 2; }
      else if (nxt === 't') { val += '\t'; i += 2; }
      else if (nxt === 'u' && src[i + 2] === '{') {
        const close = src.indexOf('}', i + 3);
        if (close !== -1) {
          const cp = parseInt(src.slice(i + 3, close), 16);
          val += Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
          i = close + 1;
        } else { val += nxt; i += 2; }
      } else if (nxt === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) {
        val += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
        i += 6;
      } else { val += nxt; i += 2; }
      continue;
    }
    if (ch === quote) return { type: 'str', value: val, start: startIdx, end: i + 1 };
    val += ch;
    i += 1;
  }
  return { type: 'str', value: val, start: startIdx, end: src.length };
}

function consumeTemplateToken(src, startIdx) {
  let i = startIdx + 1, val = '', hasExpr = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') { val += src[i + 1] || ''; i += 2; continue; }
    if (ch === '`') return { type: 'tpl', value: val, hasExpr, start: startIdx, end: i + 1 };
    if (ch === '$' && src[i + 1] === '{') {
      hasExpr = true;
      i += 2;
      let depth = 1;
      while (i < src.length && depth > 0) {
        if (src[i] === "'" || src[i] === '"') { i = decodeStringToken(src, i).end; continue; }
        if (src[i] === '`') { i = consumeTemplateToken(src, i).end; continue; }
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') depth -= 1;
        i += 1;
      }
      continue;
    }
    val += ch;
    i += 1;
  }
  return { type: 'tpl', value: val, hasExpr, start: startIdx, end: i + 1 };
}

export function tokenizeTsSource(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i], nxt = src[i + 1] || '';
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === '/' && nxt === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (ch === '/' && nxt === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1; i += 2; continue; }
    if (ch === '"' || ch === "'") { const t = decodeStringToken(src, i); tokens.push(t); i = t.end; continue; }
    if (ch === '`') { const t = consumeTemplateToken(src, i); tokens.push(t); i = t.end; continue; }
    if (ch === '.' && nxt === '.' && src[i + 2] === '.') { tokens.push({ type: 'spread', value: '...', start: i, end: i + 3 }); i += 3; continue; }
    if ('{}[]():,;=<>|&?!'.includes(ch)) { tokens.push({ type: 'punct', value: ch, start: i, end: i + 1 }); i += 1; continue; }
    if (/[0-9]/.test(ch)) {
      const s = i;
      while (i < src.length && /[0-9._xXa-fA-Fn]/.test(src[i])) i += 1;
      tokens.push({ type: 'num', value: src.slice(s, i), start: s, end: i });
      continue;
    }
    const cp = String.fromCodePoint(src.codePointAt(i));
    if (UNICODE_IDENT_START_RE.test(cp)) {
      const s = i;
      i += cp.length;
      while (i < src.length) {
        const c2 = String.fromCodePoint(src.codePointAt(i));
        if (!UNICODE_IDENT_PART_RE.test(c2)) break;
        i += c2.length;
      }
      tokens.push({ type: 'id', value: src.slice(s, i), start: s, end: i });
      continue;
    }
    i += cp.length;
  }
  return tokens;
}

function findRootObjectBraceIdx(tokens) {
  for (let i = 0; i < tokens.length - 1; i++) {
    const t = tokens[i], n1 = tokens[i + 1];
    if (t.type === 'id' && t.value === 'export' && n1.type === 'id' && n1.value === 'default') {
      if (tokens[i + 2]?.value === '{') return i + 2;
      if (tokens[i + 2]?.type === 'id') {
        const targetId = tokens[i + 2].value;
        for (let k = 0; k < i; k++) {
          if (tokens[k].type === 'id' && (tokens[k].value === 'const' || tokens[k].value === 'let') && tokens[k + 1]?.value === targetId) {
            for (let m = k + 2; m < i; m++) { if (tokens[m].value === '=' && tokens[m + 1]?.value === '{') return m + 1; }
          }
        }
      }
    }
    if (t.type === 'id' && t.value === 'export' && n1.type === 'id' && (n1.value === 'const' || n1.value === 'let')) {
      for (let m = i + 3; m < Math.min(tokens.length - 1, i + 25); m++) {
        if (tokens[m].value === ';') break;
        if (tokens[m].value === '=' && tokens[m + 1]?.value === '{') return m + 1;
      }
    }
    if (t.type === 'id' && t.value === 'exports' && n1.value === '=' && tokens[i + 2]?.value === '{') return i + 2;
  }
  return tokens.findIndex((tk) => tk.value === '{');
}

function skipBalancedExpr(tokens, startIdx) {
  let i = startIdx, dBrace = 0, dBrack = 0, dParen = 0;
  while (i < tokens.length) {
    const v = tokens[i].value;
    if (dBrace === 0 && dBrack === 0 && dParen === 0 && (v === ',' || v === '}')) break;
    if (v === '{') dBrace += 1;
    else if (v === '}') dBrace = Math.max(0, dBrace - 1);
    else if (v === '[') dBrack += 1;
    else if (v === ']') dBrack = Math.max(0, dBrack - 1);
    else if (v === '(') dParen += 1;
    else if (v === ')') dParen = Math.max(0, dParen - 1);
    i += 1;
  }
  return i;
}

function parseObjectNode(tokens, openIdx, prefix, duplicateKeys, src) {
  const props = [], byKey = new Map();
  let i = openIdx + 1;
  while (i < tokens.length && tokens[i].value !== '}') {
    if (tokens[i].value === ',') { i += 1; continue; }
    if (tokens[i].type === 'spread') { i = skipBalancedExpr(tokens, i + 1); continue; }
    let key = null, isQuoted = false, nextIdx = i + 1;
    if (tokens[i].type === 'str' || tokens[i].type === 'id' || tokens[i].type === 'num') {
      key = tokens[i].value;
      isQuoted = tokens[i].type === 'str';
    } else if (tokens[i].value === '[' && (tokens[i + 1]?.type === 'str' || tokens[i + 1]?.type === 'num') && tokens[i + 2]?.value === ']') {
      key = tokens[i + 1].value;
      isQuoted = true;
      nextIdx = i + 3;
    } else { i = skipBalancedExpr(tokens, i + 1); continue; }
    if (tokens[nextIdx]?.value !== ':') { i = skipBalancedExpr(tokens, nextIdx); continue; }
    const valIdx = nextIdx + 1, fullPath = prefix ? `${prefix}.${key}` : key;
    if (byKey.has(key)) duplicateKeys.push({ key, fullPath });
    if (tokens[valIdx]?.value === '{') {
      const child = parseObjectNode(tokens, valIdx, fullPath, duplicateKeys, src);
      const node = { key, fullPath, isQuoted, kind: 'object', child, valStart: tokens[valIdx].start, valEnd: child.closeTok.end };
      props.push(node);
      byKey.set(key, node);
      i = child.nextTokenIdx;
    } else {
      const endExprIdx = skipBalancedExpr(tokens, valIdx), firstVal = tokens[valIdx];
      const valEnd = endExprIdx > valIdx ? tokens[endExprIdx - 1].end : (firstVal?.end || tokens[nextIdx].end);
      const scalar = (firstVal && (firstVal.type === 'str' || (firstVal.type === 'tpl' && !firstVal.hasExpr)))
        ? firstVal.value
        : src.slice(firstVal ? firstVal.start : tokens[nextIdx].end, valEnd).trim();
      const node = { key, fullPath, isQuoted, kind: 'scalar', scalarValue: scalar, valStart: firstVal?.start || 0, valEnd };
      props.push(node);
      byKey.set(key, node);
      i = endExprIdx;
    }
  }
  const closeTok = tokens[i] || { value: '}', start: src.length, end: src.length };
  return { openTok: tokens[openIdx], closeTok, props, byKey, nextTokenIdx: i + 1 };
}

export function extractTsObjectKeyMap(rawSrc) {
  const src = String(rawSrc || ''), tokens = tokenizeTsSource(src);
  const openIdx = findRootObjectBraceIdx(tokens), duplicateKeys = [];
  if (openIdx === -1) return { keys: new Set(), valueMap: new Map(), duplicateKeys, preferFlat: false, ast: null };
  const ast = parseObjectNode(tokens, openIdx, '', duplicateKeys, src);
  const keys = new Set(), valueMap = new Map();
  let flatDotted = 0, nestedObjs = 0;
  const walk = (objNode, depth) => {
    for (const p of objNode.props) {
      if (depth === 0 && p.key.includes('.')) flatDotted += 1;
      if (p.kind === 'object') { nestedObjs += 1; walk(p.child, depth + 1); }
      else { keys.add(p.fullPath); valueMap.set(p.fullPath, p.scalarValue); }
    }
  };
  walk(ast, 0);
  return { keys, valueMap, duplicateKeys, preferFlat: flatDotted > 0 && nestedObjs === 0, ast };
}

export function inspectLocaleFileAst(fullPath) {
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return { keys: new Set(), duplicateKeys: [] };
  const raw = fs.readFileSync(fullPath, 'utf8');
  if (fullPath.endsWith('.json')) {
    try {
      const parsed = JSON.parse(raw || '{}'), keys = new Set();
      const walk = (o, pref) => {
        if (!o || typeof o !== 'object' || Array.isArray(o)) return;
        for (const [k, v] of Object.entries(o)) {
          const fp = pref ? `${pref}.${k}` : k;
          if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, fp);
          else keys.add(fp);
        }
      };
      walk(parsed, '');
      const jTokens = tokenizeTsSource(`(${raw})`), openIdx = jTokens.findIndex((t) => t.value === '{'), dups = [];
      if (openIdx !== -1) parseObjectNode(jTokens, openIdx, '', dups, `(${raw})`);
      return { keys, duplicateKeys: dups };
    } catch { return { keys: new Set(), duplicateKeys: [] }; }
  }
  const res = extractTsObjectKeyMap(raw);
  return { keys: res.keys, duplicateKeys: res.duplicateKeys };
}

export function extractLocaleKeysFromFile(fullPath) {
  return inspectLocaleFileAst(fullPath).keys;
}
