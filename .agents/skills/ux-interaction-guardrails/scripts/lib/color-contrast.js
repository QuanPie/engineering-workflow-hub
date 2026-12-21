import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, SETS } from './catalog.js';

// Representative sRGB hex table for Tailwind v3/v4 palette shades (50..950)
const SHADE_ANCHORS = {
  neutral: { 50: '#f8fafc', 100: '#f1f5f9', 200: '#e2e8f0', 300: '#cbd5e1', 400: '#94a3b8', 500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1e293b', 900: '#0f172a', 950: '#020617' },
  gray:    { 50: '#f9fafb', 100: '#f3f4f6', 200: '#e5e7eb', 300: '#d1d5db', 400: '#9ca3af', 500: '#6b7280', 600: '#4b5563', 700: '#374151', 800: '#1f2937', 900: '#111827', 950: '#030712' },
  zinc:    { 50: '#fafafa', 100: '#f4f4f5', 200: '#e4e4e7', 300: '#d4d4d8', 400: '#a1a1aa', 500: '#71717a', 600: '#52525b', 700: '#3f3f46', 800: '#27272a', 900: '#18181b', 950: '#09090b' },
  red:     { 50: '#fef2f2', 100: '#fee2e2', 200: '#fecaca', 300: '#fca5a5', 400: '#f87171', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b', 900: '#7f1d1d', 950: '#450a0a' },
  amber:   { 50: '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f', 950: '#451a03' },
  emerald: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b', 950: '#022c22' },
  cyan:    { 50: '#ecfeff', 100: '#cffafe', 200: '#a5f3fc', 300: '#67e8f9', 400: '#22d3ee', 500: '#06b6d4', 600: '#0891b2', 700: '#0e7490', 800: '#155e75', 900: '#164e63', 950: '#083344' },
  blue:    { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554' },
  indigo:  { 50: '#eef2ff', 100: '#e0e7ff', 200: '#c7d2fe', 300: '#a5b4fc', 400: '#818cf8', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81', 950: '#1e1b4b' },
  violet:  { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065' },
  pink:    { 50: '#fdf2f8', 100: '#fce7f3', 200: '#fbcfe8', 300: '#f9a8d4', 400: '#f472b6', 500: '#ec4899', 600: '#db2777', 700: '#be185d', 800: '#9d174d', 900: '#831843', 950: '#500724' }
};

const FAMILY_TO_ANCHOR = {
  slate: 'neutral', gray: 'gray', zinc: 'zinc', neutral: 'zinc', stone: 'zinc',
  red: 'red', rose: 'red', orange: 'amber', amber: 'amber', yellow: 'amber',
  lime: 'emerald', green: 'emerald', emerald: 'emerald', teal: 'emerald',
  cyan: 'cyan', sky: 'blue', blue: 'blue', indigo: 'indigo',
  violet: 'violet', purple: 'violet', fuchsia: 'pink', pink: 'pink'
};

export function hexToRgb(hex) {
  const clean = hex.replace(/^#/, '').trim();
  if (clean.length === 3) {
    return [parseInt(clean[0] + clean[0], 16), parseInt(clean[1] + clean[1], 16), parseInt(clean[2] + clean[2], 16)];
  }
  if (clean.length >= 6) {
    return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
  }
  return null;
}

function parseColorValueString(rawVal) {
  const v = String(rawVal || '').trim();
  if (v.startsWith('#')) {
    const rgb = hexToRgb(v);
    return rgb ? [...rgb, 1] : null;
  }
  const rgbM = v.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,/\s]+([\d.]+))?\s*\)/i);
  if (rgbM) {
    return [Number(rgbM[1]), Number(rgbM[2]), Number(rgbM[3]), rgbM[4] !== undefined ? Number(rgbM[4]) : 1];
  }
  // HSL space-separated shadcn tokens e.g. "222.2 84% 4.9%"
  const hslM = v.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%(?:\s*\/\s*([\d.]+)%?)?$/);
  if (hslM) {
    const h = Number(hslM[1]) / 360;
    const s = Number(hslM[2]) / 100;
    const l = Number(hslM[3]) / 100;
    const a = hslM[4] !== undefined ? (hslM[4].includes('.') && Number(hslM[4]) <= 1 ? Number(hslM[4]) : Number(hslM[4]) / 100) : 1;
    if (s === 0) { const c = Math.round(l * 255); return [c, c, c, a]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255), a];
  }
  return null;
}

export function loadProjectCssVarColors(repoRoot, sourceRoots = ['.']) {
  const vars = { light: {}, dark: {} };
  const roots = sourceRoots && sourceRoots.length ? sourceRoots : ['.'];
  for (const sr of roots) {
    const dir = path.join(repoRoot, sr);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    const stack = [dir];
    let seen = 0;
    while (stack.length > 0 && seen < 30) {
      const cur = stack.pop();
      let ents = [];
      try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
      for (const ent of ents) {
        if (SETS.ignoreDirs.has(ent.name)) continue;
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) stack.push(full);
        else if (ent.isFile() && ent.name.endsWith('.css')) {
          seen += 1;
          try {
            const css = fs.readFileSync(full, 'utf8');
            const blocks = css.match(/(?::root|\.dark|\[data-theme=["']dark["']\])\s*\{[^{}]*\}/g) || [];
            for (const blk of blocks) {
              const bucket = /\.dark|data-theme/.test(blk) ? vars.dark : vars.light;
              const declRe = /--([A-Za-z0-9_-]+)\s*:\s*([^;\n}]+);/g;
              let m;
              while ((m = declRe.exec(blk)) !== null) {
                const parsed = parseColorValueString(m[2]);
                if (parsed) bucket[m[1]] = parsed;
              }
            }
          } catch {}
        }
      }
    }
  }
  return vars;
}

export function compositeRgba(fgRgba, bgRgb) {
  const a = Math.max(0, Math.min(1, fgRgba[3] ?? 1));
  return [
    Math.round(fgRgba[0] * a + bgRgb[0] * (1 - a)),
    Math.round(fgRgba[1] * a + bgRgb[1] * (1 - a)),
    Math.round(fgRgba[2] * a + bgRgb[2] * (1 - a))
  ];
}

export function relativeLuminance(rgb) {
  const lin = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(rgbA, rgbB) {
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function extractColorToken(utilText, prefix, polarity, cssVars = null) {
  // 1. Named Tailwind palette: bg-indigo-500/15, border-slate-600, ring-white/20
  const palRe = new RegExp(`\\b${prefix}-(white|black|(?:slate|gray|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-(?:50|100|200|300|400|500|600|700|800|900|950))(?:\\/(\\d+))?\\b`);
  const pm = utilText.match(palRe);
  if (pm) {
    const token = pm[1];
    const alpha = pm[2] !== undefined ? Number(pm[2]) / 100 : 1;
    if (token === 'white') return { label: `${prefix}-white${pm[2] ? '/' + pm[2] : ''}`, rgba: [255, 255, 255, alpha] };
    if (token === 'black') return { label: `${prefix}-black${pm[2] ? '/' + pm[2] : ''}`, rgba: [0, 0, 0, alpha] };
    const [fam, shade] = token.split('-');
    const anchor = SHADE_ANCHORS[FAMILY_TO_ANCHOR[fam] || 'neutral'];
    const hex = anchor ? anchor[Number(shade)] : null;
    if (hex) {
      const rgb = hexToRgb(hex);
      return { label: `${prefix}-${token}${pm[2] ? '/' + pm[2] : ''}`, rgba: [...rgb, alpha] };
    }
  }
  // 2. Arbitrary hex/rgb: bg-[#141824]/80 or bg-[rgba(15,23,42,0.9)]
  const arbRe = new RegExp(`\\b${prefix}-\\[([^\\]]+)\\](?:\\/(\\d+))?`);
  const am = utilText.match(arbRe);
  if (am) {
    const varMatch = am[1].match(/var\(--([A-Za-z0-9_-]+)\)/);
    if (varMatch && cssVars) {
      const found = (polarity === 'dark' ? cssVars.dark[varMatch[1]] : null) || cssVars.light[varMatch[1]];
      if (found) {
        const mult = am[2] !== undefined ? Number(am[2]) / 100 : 1;
        return { label: `${prefix}-[var(--${varMatch[1]})]`, rgba: [found[0], found[1], found[2], (found[3] ?? 1) * mult] };
      }
    }
    const parsed = parseColorValueString(am[1]);
    if (parsed) {
      const mult = am[2] !== undefined ? Number(am[2]) / 100 : 1;
      return { label: `${prefix}-[${am[1]}]`, rgba: [parsed[0], parsed[1], parsed[2], parsed[3] * mult] };
    }
  }
  // 3. Semantic CSS variable alias classes: bg-secondary/40, bg-card, border-border, border-input
  if (cssVars) {
    const semRe = new RegExp(`\\b${prefix}-(background|card|popover|secondary|muted|accent|border|input)(?:\\/(\\d+))?\\b`);
    const sm = utilText.match(semRe);
    if (sm) {
      const found = (polarity === 'dark' ? cssVars.dark[sm[1]] : null) || cssVars.light[sm[1]];
      if (found) {
        const mult = sm[2] !== undefined ? Number(sm[2]) / 100 : 1;
        return { label: `${prefix}-${sm[1]}${sm[2] ? '/' + sm[2] : ''}`, rgba: [found[0], found[1], found[2], (found[3] ?? 1) * mult] };
      }
    }
  }
  return null;
}

const CONTAINER_OPEN_RE = /<(?:div|article|section|aside|main|nav|header|footer|form|li|td|th|Card|a-card|Modal|Drawer)\b/g;
const CONTAINER_CLOSE_RE = /<\/(?:div|article|section|aside|main|nav|header|footer|form|li|td|th|Card|a-card|Modal|Drawer)>/g;

export function resolveParentSurfaceRgb(lines, startLine, polarity, expandClassText, cssVars) {
  const defaultBg = polarity === 'dark' ? [15, 23, 42] : [255, 255, 255]; // slate-900 vs white
  let closedSiblings = 0;
  for (let li = startLine - 2; li >= Math.max(0, startLine - 80); li--) {
    const line = lines[li];
    const closes = (line.match(CONTAINER_CLOSE_RE) || []).length;
    const opens = (line.match(CONTAINER_OPEN_RE) || []).length;
    closedSiblings += closes;
    if (opens > 0) {
      if (closedSiblings >= opens) {
        closedSiblings -= opens;
        continue; // closed sibling container block; not an enclosing parent!
      }
      closedSiblings = 0;
      const expanded = expandClassText(line);
      const bgTok = extractColorToken(expanded, 'bg', polarity, cssVars);
      if (bgTok && (bgTok.rgba[3] ?? 1) >= 0.7) {
        return compositeRgba(bgTok.rgba, defaultBg);
      }
    }
  }
  return defaultBg;
}

export function checkSurfaceCamouflage(tag, expandedBaseUtils, rawTag, lines, polarity, expandClassText, cssVars, isInteractive) {
  const isSemanticBadge = SETS.semanticBadgeTags.has(tag.tagName);
  if (!isInteractive && !isSemanticBadge) return null;

  // Exempt dialog/alertdialog container shells, tablist wrappers, and floating media-overlay scrims
  if (/\brole=["'](?:dialog|alertdialog|tablist)["']|\baria-modal=["']true["']/.test(rawTag)) return null;
  if (/\b(?:absolute|fixed)\b/.test(expandedBaseUtils)) return null;

  // Exempt media thumbnail buttons (<button><img .../></button>) whose background is only image letterboxing
  const innerLookahead = lines.slice(tag.startLine - 1, Math.min(lines.length, tag.endLine + 7)).join('\n');
  if (/<(?:img|Image|video|picture)\b|\bobject-cover\b/i.test(innerLookahead)) return null;

  // Ghost/transparent buttons without an explicit surface fill are intentional text/icon buttons
  if (/\bbg-transparent\b/.test(expandedBaseUtils)) return null;
  const bgTok = extractColorToken(expandedBaseUtils, 'bg', polarity, cssVars);
  if (!bgTok) return null;

  const parentRgb = resolveParentSurfaceRgb(lines, tag.startLine, polarity, expandClassText, cssVars);
  const fillRgb = compositeRgba(bgTok.rgba, parentRgb);
  const fillRatio = contrastRatio(fillRgb, parentRgb);

  let borderRatio = 1.0;
  let borderLabel = 'none';
  if (/\bborder(?:-(?:[trblxy]|[0248]))?\b|\bborder-[a-z#\[]/.test(expandedBaseUtils)) {
    const bTok = extractColorToken(expandedBaseUtils, 'border', polarity, cssVars);
    if (bTok) {
      borderRatio = contrastRatio(compositeRgba(bTok.rgba, parentRgb), parentRgb);
      borderLabel = bTok.label;
    }
  }
  if (/\bring(?:-[124])?\b|\bring-[a-z#\[]/.test(expandedBaseUtils)) {
    const rTok = extractColorToken(expandedBaseUtils, 'ring', polarity, cssVars);
    if (rTok) {
      const rRatio = contrastRatio(compositeRgba(rTok.rgba, parentRgb), parentRgb);
      if (rRatio > borderRatio) {
        borderRatio = rRatio;
        borderLabel = rTok.label;
      }
    }
  }

  const cfg = CATALOG.opticalContrast;
  const parentIsDark = relativeLuminance(parentRgb) <= cfg.darkSurfaceMaxLuminance;
  const minFill = !isInteractive ? cfg.badgeMinFillRatio : (parentIsDark ? cfg.darkControlMinFillRatio : cfg.lightControlMinFillRatio);
  const minBorder = !isInteractive ? cfg.badgeMinBorderRatio : (parentIsDark ? cfg.darkControlMinBorderRatio : cfg.lightControlMinBorderRatio);

  if (fillRatio < minFill && borderRatio < minBorder) {
    const fStr = fillRatio.toFixed(2);
    const bStr = borderRatio.toFixed(2);
    const kind = isInteractive ? 'Interactive control' : 'Badge';
    const advice = parentIsDark
      ? (isInteractive
          ? 'elevate interactive button/control surface (e.g. bg-slate-800/700 + border/ring-slate-500|600, or >= /30 tinted fill + /60 bright border; reserve <= /20 tints for non-clickable tags)'
          : 'step up badge surface or add >= /30 visible border')
      : 'add a visible >= 1.4:1 border (e.g. border-slate-300/400) or step fill shade away from parent card';
    return {
      fillRatio: Number(fStr),
      borderRatio: Number(bStr),
      fixHint: `${kind} (${bgTok.label}, border=${borderLabel}) has low optical separation against parent surface (fill=${fStr}:1, border=${bStr}:1); ${advice}.`
    };
  }
  return null;
}
