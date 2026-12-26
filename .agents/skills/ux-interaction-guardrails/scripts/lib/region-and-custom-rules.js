import path from 'node:path';
import { HINTS } from './catalog.js';
import { stripVariantPrefixedUtilities } from './jsx-class-expander.js';

const REGION_OPEN_TAG_RE = /<(\/?)(Modal|Drawer|Dialog|DialogContent|AlertDialogContent|SheetContent|PopoverContent|a-modal|a-drawer|el-dialog|TabPane|Tabs\.TabPane|TabsContent|TabPanel|a-tab-pane|el-tab-pane|Form|form|a-form|el-form|Card|a-card|el-card|section|fieldset)\b/g;

export function computeJsxRegionIdByLine(lines) {
  const regionByLine = new Array(lines.length).fill('root:0');
  const isClassComp = lines.some((l) => /\bclass\s+[A-Za-z0-9_]+\s+extends\s+(?:React\.)?(?:Pure)?Component\b/.test(l));
  const maxGuardDepth = isClassComp ? 2 : 1;
  let braceDepth = 0, returnGroup = 0, nextRegionSeq = 1;
  const stack = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (braceDepth <= maxGuardDepth && (/^\s*if\s*\([^)]*\)\s*(?:\{\s*)?return\b/.test(line) || (isClassComp && /^\s*return\s*\(/.test(line)))) {
      returnGroup += 1;
    }
    if (/(?:\b(?:activeTab|currentTab|selectedTab|tab|step|activeStep|view|mode|panel)\s*===\s*["'`][^"'`]+["'`]|\bcase\s+["'`][^"'`]+["'`]\s*:|\bkey\s*:\s*["'`][^"'`]+["'`]\s*,[^\n]*?(?:label|children)\b)/.test(line)) {
      stack.push({ kind: 'cond-branch', tag: '__BRANCH__', braceFloor: braceDepth, id: `br${nextRegionSeq++}` });
    }
    if (/\brole=["'](?:dialog|alertdialog|tabpanel)["']|\bfooter=\s*\{/.test(line) && !/<(?:Modal|Drawer|Dialog|TabPane|TabsContent)\b/.test(line)) {
      stack.push({ kind: 'aria-region', tag: '__ARIA__', braceFloor: braceDepth, id: `ar${nextRegionSeq++}` });
    }
    const clean = line.replace(/<[A-Za-z][A-Za-z0-9._:-]*\b(?:[^>"'`]|"[^"]*"|'[^']*'|`[^`]*`)*?\/>/g, ' ');
    let m;
    REGION_OPEN_TAG_RE.lastIndex = 0;
    while ((m = REGION_OPEN_TAG_RE.exec(clean)) !== null) {
      if (!m[1]) stack.push({ kind: 'jsx', tag: m[2], braceFloor: braceDepth, id: `${m[2]}#${nextRegionSeq++}` });
      else {
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s].tag === m[2]) { stack.splice(s, 1); break; }
        }
      }
    }
    regionByLine[i] = `rg${returnGroup}:${stack.length > 0 ? stack[stack.length - 1].id : 'page'}`;
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '{') braceDepth += 1;
      else if (line[c] === '}' && braceDepth > 0) {
        braceDepth -= 1;
        while (stack.length > 0 && (stack[stack.length - 1].kind === 'cond-branch' || stack[stack.length - 1].kind === 'aria-region') && braceDepth <= stack[stack.length - 1].braceFloor) {
          stack.pop();
        }
      }
    }
    if (braceDepth <= maxGuardDepth && /^\s*if\s*\([^)]*\)\s*return\b.*;\s*$/.test(line)) returnGroup += 1;
  }
  return regionByLine;
}

const DARK_TRUE_COND_RE = /(?:!\s*(?:isLight(?:Mode|Theme)?|lightMode)\b|\b(?:isDark(?:Mode|Theme)?|darkMode|darkTheme|prefersDark)\b|(?:theme|colorMode|mode|scheme|appearance|polarity)\s*===?\s*["'`]dark["'`]|(?:theme|colorMode|mode|scheme|appearance|polarity)\s*!==?\s*["'`]light["'`])\s*$/i;
const LIGHT_TRUE_COND_RE = /(?:!\s*(?:isDark(?:Mode|Theme)?|darkMode|darkTheme|prefersDark)\b|\b(?:isLight(?:Mode|Theme)?|lightMode)\b|(?:theme|colorMode|mode|scheme|appearance|polarity)\s*===?\s*["'`]light["'`]|(?:theme|colorMode|mode|scheme|appearance|polarity)\s*!==?\s*["'`]dark["'`])\s*$/i;

export function classifyTernaryThemeCondition(prefixBeforeQuestionMark) {
  const tail = String(prefixBeforeQuestionMark || '').slice(-90).replace(/[({\s]+$/g, '').trim();
  if (LIGHT_TRUE_COND_RE.test(tail)) return 'light-first';
  if (DARK_TRUE_COND_RE.test(tail)) return 'dark-first';
  return null;
}

export function projectBranchForPolarity(exprText, targetPolarity) {
  let src = String(exprText || '');
  if (src.includes('?')) {
    const ternaryRe = /([!A-Za-z0-9_$.\s='"=-]{2,80}?)\?\s*(["'`])([^"'`]*?)\2\s*:\s*(["'`])([^"'`]*?)\4/g;
    src = src.replace(ternaryRe, (full, cond, _q1, brA, _q2, brB) => {
      const dir = classifyTernaryThemeCondition(cond);
      if (!dir) return full;
      const darkStr = dir === 'dark-first' ? brA : brB;
      const lightStr = dir === 'dark-first' ? brB : brA;
      return ` ${targetPolarity === 'dark' ? darkStr : lightStr} `;
    });
  }
  const phLight = (src.match(/(?<![A-Za-z0-9_-]:)placeholder:(text-[A-Za-z0-9_\-\[\]/%.#]+)/g) || []).map((t) => t.replace(/^placeholder:/, ''));
  const phDark = (src.match(/\bdark:placeholder:(text-[A-Za-z0-9_\-\[\]/%.#]+)/g) || []).map((t) => t.replace(/^dark:placeholder:/, ''));
  const darkPromoted = targetPolarity === 'dark'
    ? (src.match(/(?<![A-Za-z0-9_-]:)dark:((?:bg|text|border|ring|from|via|to)-[A-Za-z0-9_\-\[\]/%.#]+)/g) || []).map((t) => t.replace(/^dark:/, ''))
    : [];
  const baseClean = stripVariantPrefixedUtilities(src);
  return {
    text: `${baseClean} ${darkPromoted.join(' ')}`.trim(),
    placeholderText: (targetPolarity === 'dark' ? [...phLight, ...phDark] : phLight).join(' ')
  };
}

export function splitThemePolarityBranches(exprText, defaultPolarity = 'light', forceDual = false) {
  const src = String(exprText || '');
  const hasDarkVariant = /\bdark:(?:bg|text|border|ring|placeholder:text|from|via|to)-/.test(src);
  let hasThemeTernary = false;
  if (src.includes('?')) {
    const ternaryRe = /([!A-Za-z0-9_$.\s='"=-]{2,80}?)\?\s*(["'`])([^"'`]*?)\2\s*:\s*(["'`])([^"'`]*?)\4/g;
    let m;
    while ((m = ternaryRe.exec(src)) !== null) {
      if (classifyTernaryThemeCondition(m[1])) { hasThemeTernary = true; break; }
    }
  }
  if (!hasDarkVariant && !hasThemeTernary && !forceDual) {
    const proj = projectBranchForPolarity(src, defaultPolarity);
    return [{ polarity: defaultPolarity, text: proj.text, placeholderText: proj.placeholderText, isThemeSwitched: false }];
  }
  const lightProj = projectBranchForPolarity(src, 'light');
  const darkProj = projectBranchForPolarity(src, 'dark');
  return [
    { polarity: 'light', text: lightProj.text, placeholderText: lightProj.placeholderText, isThemeSwitched: true },
    { polarity: 'dark', text: darkProj.text, placeholderText: darkProj.placeholderText, isThemeSwitched: true }
  ];
}

const INLINE_COLOR_LIT_RE = `["'](#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})|rgba?\(\s*\d+[\s,]+\d+[\s,]+\d+(?:[\s,/]+[\d.]+)?\s*\))["']`;

export function parseInlineHexThemeTargets(line, defaultPolarity) {
  const results = [];
  const ternRe = new RegExp(`\\bcolor\\s*:\\s*([^,?]+?)\\?\\s*${INLINE_COLOR_LIT_RE}\\s*:\\s*${INLINE_COLOR_LIT_RE}`);
  const ternColorM = line.match(ternRe);
  if (ternColorM) {
    const dir = classifyTernaryThemeCondition(ternColorM[1]);
    const bgTernRe = new RegExp(`\\bbackground(?:Color)?\\s*:\\s*([^,?]+?)\\?\\s*${INLINE_COLOR_LIT_RE}\\s*:\\s*${INLINE_COLOR_LIT_RE}`);
    const ternBgM = line.match(bgTernRe);
    const bgDir = ternBgM ? classifyTernaryThemeCondition(ternBgM[1]) : null;
    if (dir) {
      results.push({ fgLit: dir === 'dark-first' ? ternColorM[2] : ternColorM[3], bgLit: (ternBgM && bgDir) ? (bgDir === 'dark-first' ? ternBgM[2] : ternBgM[3]) : null, polarity: 'dark' });
      results.push({ fgLit: dir === 'dark-first' ? ternColorM[3] : ternColorM[2], bgLit: (ternBgM && bgDir) ? (bgDir === 'dark-first' ? ternBgM[3] : ternBgM[2]) : null, polarity: 'light' });
      return results;
    }
  }
  const singleRe = new RegExp(`\\bcolor\\s*:\\s*${INLINE_COLOR_LIT_RE}`);
  const singleM = line.match(singleRe);
  if (singleM && !/border|background/i.test(line.slice(0, singleM.index))) {
    const bgM = line.match(new RegExp(`\\bbackground(?:Color)?\\s*:\\s*${INLINE_COLOR_LIT_RE}`));
    results.push({ fgLit: singleM[1], bgLit: bgM ? bgM[1] : null, polarity: defaultPolarity });
  }
  return results;
}

function matchFileGlobSimple(relPath, globPat) {
  if (!globPat || globPat === '*') return true;
  const norm = String(globPat).replace(/\\/g, '/');
  const reStr = '^' + norm.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '(?:.+/)?').replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*') + '$';
  return new RegExp(reStr).test(relPath);
}

const CJK_UI_TEXT_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]{2,}/;
const EN_MULTIWORD_COPY_RE = /^[A-Z][a-z]{2,}(?:\s+[A-Za-z]{2,}){1,7}[.?!:]?$/;
const I18N_CALL_GUARD_RE = /\b(?:t|i18n\.t|\$t|formatMessage)\s*\(|<Trans\b/;

export function runProjectConventionAndCustomRules({ content, lines, tags, relPath, profile, pushHit }) {
  const conv = profile?.conventionsConfig || {};
  const enforceI18n = Boolean(conv.enforceI18n);
  const enforceDualTheme = Boolean(conv.enforceDualThemeTokens || (profile?.themePolarity === 'dual' && profile?.uiLibraries?.includes('tailwindcss') && conv.enforceDualThemeTokens !== false));
  const fileHasThemeTernary = /\b(?:isDark(?:Mode|Theme)?|darkMode|colorMode)\b|theme\s*===\s*["']dark["']/.test(content);

  if (enforceI18n && !/(?:\.stories\.|\.test\.|\.spec\.|locales\/|i18n\/|mock)/i.test(relPath)) {
    for (const tag of tags) {
      if (/^(?:script|style|code|pre|svg|path)$/i.test(tag.tagName)) continue;
      const snippet = tag.rawTag.replace(/\s+/g, ' ').trim().slice(0, 110);
      if (tag.inlineInner && !tag.inlineInner.includes('{') && !I18N_CALL_GUARD_RE.test(tag.inlineInner)) {
        const plain = tag.inlineInner.replace(/<[^>]+>/g, '').trim();
        if (CJK_UI_TEXT_RE.test(plain) || EN_MULTIWORD_COPY_RE.test(plain)) {
          pushHit({ startLine: tag.startLine, endLine: tag.endLine, tagName: tag.tagName, stage: 2, severity: 'medium', batchable: true, rule: 'I18N_HARDCODED_UI_STRING', snippet: `${snippet}${plain.slice(0, 24)}`, fixHint: HINTS.I18N_HARDCODED_UI_STRING });
          continue;
        }
      }
      const attrM = tag.rawTag.match(/\b(?:placeholder|label|title|aria-label|okText|cancelText|emptyText)\s*=\s*["']([^"']{2,60})["']/);
      if (attrM && (CJK_UI_TEXT_RE.test(attrM[1]) || EN_MULTIWORD_COPY_RE.test(attrM[1].trim()))) {
        pushHit({ startLine: tag.startLine, endLine: tag.endLine, tagName: tag.tagName, stage: 2, severity: 'medium', batchable: true, rule: 'I18N_HARDCODED_UI_STRING', snippet, fixHint: HINTS.I18N_HARDCODED_UI_STRING });
      }
    }
  }

  // Symmetric Dual-Theme Counterpart Guard: flags BOTH light-only tokens lacking dark:* AND dark-only tokens lacking a Daytime light base!
  if (enforceDualTheme && !fileHasThemeTernary) {
    for (const tag of tags) {
      const clsM = tag.rawTag.match(/\b(?:className|class)\s*=\s*(?:["']([^"']+)["']|\{([\s\S]*?)\})/);
      if (!clsM) continue;
      const clsTxt = clsM[1] || clsM[2] || '';
      if (/\bdark:(?:bg|text|border)-/.test(clsTxt) || classifyTernaryThemeCondition(clsTxt)) continue;
      const base = stripVariantPrefixedUtilities(clsTxt);
      const isLayoutShell = /^(?:div|section|main|aside|header|article|nav|form|Card|Modal)$/.test(tag.tagName);
      const hasLightOnlyBg = isLayoutShell && /\bbg-(?:white|(?:slate|gray|zinc|neutral)-(?:50|100))(?![/-])\b/.test(base) && !/\btext-(?:slate|gray|zinc|neutral)-950\b/.test(base);
      const hasLightOnlyDarkText = /\btext-(?:slate|gray|zinc|neutral)-(?:800|900|950)(?![/-])\b/.test(base) && !/\bbg-(?:white|(?:amber|yellow|emerald|sky)-[1234]00)\b/.test(base);
      const hasDarkOnlyBg = isLayoutShell && /\bbg-(?:(?:slate|gray|zinc|neutral|stone)-(?:800|900|950)|white\/(?:5|10|15|20))\b/.test(base);
      const hasDarkOnlyLightText = /\btext-(?:(?:slate|gray|zinc|neutral)-(?:100|200|300)|(?:indigo|blue|emerald|rose|amber)-(?:200|300))(?![/-])\b/.test(base) && !/\bbg-(?:black|(?:slate|gray|zinc|neutral|indigo|blue|emerald|rose)-(?:600|700|800|900|950))\b/.test(base);
      if (hasLightOnlyBg || hasLightOnlyDarkText || hasDarkOnlyBg || hasDarkOnlyLightText) {
        pushHit({ startLine: tag.startLine, endLine: tag.endLine, tagName: tag.tagName, stage: 2, severity: 'medium', batchable: true, rule: 'DUAL_THEME_MISSING_DARK_COUNTERPART', snippet: tag.rawTag.replace(/\s+/g, ' ').trim().slice(0, 110), fixHint: HINTS.DUAL_THEME_MISSING_DARK_COUNTERPART });
      }
    }
  }

  const customRules = Array.isArray(profile?.customRules) ? profile.customRules : [];
  for (const cr of customRules) {
    if (!cr || !cr.id || !cr.pattern || (cr.fileGlob && !matchFileGlobSimple(relPath, cr.fileGlob))) continue;
    let re, exRe = null, reqRe = null;
    try {
      re = new RegExp(cr.pattern);
      if (cr.excludePattern) exRe = new RegExp(cr.excludePattern);
      if (cr.requirePattern) reqRe = new RegExp(cr.requirePattern);
    } catch { continue; }
    const sev = ['high', 'medium', 'low'].includes(cr.severity) ? cr.severity : 'medium';
    const hint = cr.fixHint || `Violates project custom rule ${cr.id} (${path.basename(relPath)}).`;
    if (cr.target === 'jsx-tag' || cr.target === 'jsx-text') {
      for (const tag of tags) {
        const hay = cr.target === 'jsx-text' ? (tag.inlineInner || '') : tag.rawTag;
        if (hay && re.test(hay) && !(exRe && exRe.test(hay)) && !(reqRe && !reqRe.test(hay))) {
          pushHit({ startLine: tag.startLine, endLine: tag.endLine, tagName: tag.tagName, stage: 2, severity: sev, batchable: Boolean(cr.batchable), rule: cr.id, snippet: tag.rawTag.replace(/\s+/g, ' ').trim().slice(0, 110), fixHint: hint });
        }
      }
    } else {
      for (let idx = 0; idx < lines.length; idx++) {
        const ln = lines[idx];
        if (re.test(ln) && !(exRe && exRe.test(ln)) && !(reqRe && !reqRe.test(ln))) {
          pushHit({ startLine: idx + 1, endLine: idx + 1, stage: 2, severity: sev, batchable: Boolean(cr.batchable), rule: cr.id, snippet: ln.trim().slice(0, 110), fixHint: hint });
        }
      }
    }
  }
}
