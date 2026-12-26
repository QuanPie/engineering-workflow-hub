import fs from 'node:fs';
import path from 'node:path';
import { SETS, PATTERNS, HINTS } from './catalog.js';
import { isInitialLoadOrSuspenseSpin } from './semantic-anchors-and-idioms.js';
import { isIgnoredOrNestedWorktreeDir } from './fs-and-baseline.js';
import { isExplanatoryTitleString, isExemptNonSemanticClick, extractTopLevelTitleLiteral } from './jsx-class-expander.js';

export function evaluateStage1AndTypographyTagRules(ctx) {
  const {
    tag, content, lines, baseName, profile, options,
    expandedTag, ownClasses, baseUtilitiesOnly, flatSnippet,
    interactiveHere, fileHasAutogrowHelper, isRepeatingPerfSurface,
    isDedicatedModalPrimitive, isFrameworkWidgetSurface, pushTagHit
  } = ctx;
  const { tagName, isPascal, startLine, endLine, rawTag, inlineInner, inMapLoop } = tag;
  let decorativeMicroDelta = 0;

    if (!isPascal && !/^(?:iframe|svg|style|link|meta)$/i.test(tagName)) {
      const titleVal = extractTopLevelTitleLiteral(rawTag);
      if (titleVal !== null && (options.strictTitles || isExplanatoryTitleString(titleVal))) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'high', batchable: false, rule: 'HTML_NATIVE_TITLE', snippet: flatSnippet, fixHint: HINTS.HTML_NATIVE_TITLE });
      }
    }

    const insideFrameworkDom = isFrameworkWidgetSurface || (/\b(?:ag-cell|ag-row|ag-header|x6-node)\b|\breact-flow__|\bg6-/.test(expandedTag)) || /<(?:svg|g|canvas|foreignObject)\b/.test(lines.slice(Math.max(0, startLine - 10), startLine).join('\n'));
    if (!insideFrameworkDom && (tagName === 'div' || tagName === 'span') && /\b(?:onClick|@click)/.test(rawTag) && !/\b(?:role=|tabIndex|tabindex)\b/.test(rawTag) && !isExemptNonSemanticClick(rawTag)) {
      pushTagHit({ startLine, endLine, stage: 1, severity: 'high', batchable: false, rule: 'NON_SEMANTIC_CLICK', snippet: flatSnippet, fixHint: HINTS.NON_SEMANTIC_CLICK });
    }

    if (/\bfixed\s+inset-0\b/.test(expandedTag)) {
      const windowText = lines.slice(Math.max(0, startLine - 4), Math.min(lines.length, endLine + 15)).join('\n');
      const hasDialogRole = /role=["'](?:dialog|alertdialog)["']|\baria-modal\b|<Modal\b|<Drawer\b|<a-modal\b|<a-drawer\b|<dialog\b|\baria-hidden=["']true["']/.test(windowText);
      if (!hasDialogRole) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'high', batchable: false, rule: 'OVERLAY_MISSING_DIALOG_ROLE', snippet: flatSnippet, fixHint: HINTS.OVERLAY_MISSING_DIALOG_ROLE });
      } else if (profile?.hasSharedModalComponent && !isDedicatedModalPrimitive && /role=["'](?:dialog|alertdialog)["']/.test(windowText)) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'low', batchable: false, rule: 'ADHOC_MODAL_BYPASS', snippet: flatSnippet, fixHint: HINTS.ADHOC_MODAL_BYPASS });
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
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'MODAL_UNBOUNDED_HEIGHT', snippet: flatSnippet, fixHint: HINTS.MODAL_EXCESS_VH });
      } else if (!hasHeightBound && !isPascal) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'MODAL_UNBOUNDED_HEIGHT', snippet: flatSnippet, fixHint: HINTS.MODAL_MISSING_CAP });
      }
    }

    if (SETS.layoutBoxTags.has(tagName)) {
      const hasWideFixed = /\b(?:w-(?:72|80|96)|(?:min-)?w-\[(?:2[89]\d|[3-9]\d{2}|1\d{3})px\])\b/.test(baseUtilitiesOnly);
      const hasResponsiveOrOverlay = /\b(?:sm|md|lg|xl|2xl):(?:w-|max-w-|block|flex|grid|static|hidden)\b|\bmax-w-full\b|\bw-full\b|\bfixed\b|\babsolute\b|role=["'](?:dialog|alertdialog)["']/.test(expandedTag);
      if (hasWideFixed && !hasResponsiveOrOverlay) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'RIGID_WIDE_PANEL', snippet: flatSnippet, fixHint: HINTS.RIGID_WIDE_PANEL });
      }
    }

    if ((tagName === 'Spin' || tagName === 'a-spin') && !/\bdelay\b/.test(rawTag) && !isInitialLoadOrSuspenseSpin(lines, startLine, rawTag)) {
      pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: true, rule: 'SPIN_MISSING_DELAY', snippet: flatSnippet, fixHint: HINTS.SPIN_MISSING_DELAY });
    }

    if (SETS.formControlTags.has(tagName) && /\btext-(?:xs|sm)\b/.test(ownClasses || expandedTag) && !/\b(?:md|sm|lg):text-(?:xs|sm)\b|\btext-base\b/.test(ownClasses || expandedTag)) {
      pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: true, rule: 'MOBILE_SUB_16PX_INPUT', snippet: flatSnippet, fixHint: HINTS.MOBILE_SUB_16PX_INPUT });
    }

    if (SETS.textareaTags.has(tagName) || (tagName === 'el-input' && /type=["']textarea["']/.test(rawTag))) {
      const locksHeightOrResize = /\bresize-none\b|\bh-(?:\d+|\[[^\]]+\])\b/.test(baseUtilitiesOnly);
      const hasTagAutogrow = /\b(?:autoSize|autosize|field-sizing)\b/.test(expandedTag) || fileHasAutogrowHelper;
      if (locksHeightOrResize && !hasTagAutogrow) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'RIGID_TEXTAREA_NO_AUTOGROW', snippet: flatSnippet, fixHint: HINTS.RIGID_TEXTAREA_NO_AUTOGROW });
      }
    }

    if (SETS.singlelineInputTags.has(tagName)) {
      if (!PATTERNS.nonProseInputTypesRe.test(rawTag) && !PATTERNS.searchOrFilterInputRe.test(rawTag) && PATTERNS.longProseInputRe.test(rawTag)) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: false, rule: 'LONG_TEXT_IN_SINGLELINE_INPUT', snippet: flatSnippet, fixHint: HINTS.LONG_TEXT_IN_SINGLELINE_INPUT });
      }
    }

    // LIST_IMAGE_MISSING_LAZY_DECODE: repeating list/card <img> without loading="lazy" or decoding="async"
    if (tagName === 'img' && (inMapLoop || isRepeatingPerfSurface)) {
      const isEagerPriority = /\bfetchPriority=["']high["']|\bloading=["']eager["']|\bpriority\b/i.test(rawTag);
      const hasLazyAndAsync = /\bloading=["']lazy["']/.test(rawTag) && /\bdecoding=["']async["']/.test(rawTag);
      if (!isEagerPriority && !hasLazyAndAsync) {
        pushTagHit({ startLine, endLine, stage: 1, severity: 'medium', batchable: true, rule: 'LIST_IMAGE_MISSING_LAZY_DECODE', snippet: flatSnippet, fixHint: HINTS.LIST_IMAGE_MISSING_LAZY_DECODE });
      }
    }

    // SUB_12PX: flag readable/interactive <12px (or <0.75rem), including <Label> & text <Badge>/<Tag> (aligning --verify-fix with Final Judge!)
    const sub12PxM = (ownClasses || expandedTag).match(/\btext-\[(\d+(?:\.\d+)?)px\]/);
    const sub12RemM = !sub12PxM ? (ownClasses || expandedTag).match(/\btext-\[(0\.\d+)rem\]/) : null;
    const sub12PxVal = sub12PxM ? Number(sub12PxM[1]) : (sub12RemM ? Math.round(Number(sub12RemM[1]) * 160) / 10 : null);
    if (sub12PxVal !== null) {
      const px = sub12PxVal;
      if (px < 12) {
        const anc4 = lines.slice(Math.max(0, startLine - 4), Math.max(0, startLine - 1)).join('\n');
        const nearButtonAnc = (anc4.lastIndexOf('<button') > anc4.lastIndexOf('</button')) || (anc4.lastIndexOf('<a ') > anc4.lastIndexOf('</a>'));
        const isPureNumericCounter = inlineInner !== null && /^(?:\d+\+?|\{[A-Za-z0-9_$.]*(?:count|len|length|unread|num|total)[A-Za-z0-9_$.]*\})$/i.test(inlineInner);
        const isSemanticTextBadge = SETS.semanticBadgeTags.has(tagName) && !isPureNumericCounter;
        const isReadableOrInteractive = !insideFrameworkDom && (px <= 9 || SETS.readableTextTags.has(tagName) || isSemanticTextBadge || interactiveHere || nearButtonAnc);
        if (isReadableOrInteractive) {
          pushTagHit({
            startLine, endLine, stage: 2, severity: px <= 9 ? 'high' : 'medium', batchable: true,
            rule: 'SUB_12PX_READABLE', snippet: flatSnippet,
            fixHint: `Sub-12px (${px}px) on readable/interactive <${tagName}> harms legibility; raise to >=12px (text-xs/text-sm).`
          });
        } else {
          decorativeMicroDelta += 1;
          if (options.includeLow) {
            pushTagHit({
              startLine, endLine, stage: 2, severity: 'low', batchable: false, rule: 'SUB_12PX_BADGE', snippet: flatSnippet,
              fixHint: `Micro ${px}px badge on <${tagName}>; acceptable only for compact non-essential counters.`
            });
          }
        }
      }
    }

    if (/(?:font-size:\s*[\d.]+em\b|\btext-\[[\d.]+em\])/.test(expandedTag)) {
      pushTagHit({ startLine, endLine, stage: 2, severity: 'medium', batchable: true, rule: 'EM_FONT_UNIT', snippet: flatSnippet, fixHint: HINTS.EM_FONT_UNIT });
    }


  return { insideFrameworkDom, decorativeMicroDelta };
}

export function scanUrlSyncHooks(rootDir, sourceRoots) {
  const absRoot = path.resolve(rootDir);
  const hooks = [];
  for (const sr of (sourceRoots && sourceRoots.length ? sourceRoots : ['.'])) {
    const startDir = path.join(absRoot, sr);
    if (!fs.existsSync(startDir)) continue;
    const stack = [startDir];
    let visited = 0;
    while (stack.length > 0 && visited < 1200) {
      const cur = stack.pop();
      let ents = [];
      try { ents = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
      for (const ent of ents) {
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) {
          if (!isIgnoredOrNestedWorktreeDir(ent.name, full, absRoot)) stack.push(full);
        } else if (ent.isFile() && /\.(?:ts|tsx|js|jsx|vue)$/i.test(ent.name) && !/\.(?:test|spec|d)\./i.test(ent.name)) {
          visited += 1;
          try {
            const txt = fs.readFileSync(full, 'utf8');
            if (!/\bpopstate\b|\bhistory\.(?:pushState|replaceState)\s*\(/.test(txt)) continue;
            // Strip comments and non-event prose strings so release-note/data .ts files mentioning "popstate" in text are never misclassified as hooks!
            const stripped = txt
              .replace(/\/\*[\s\S]*?\*\//g, '')
              .replace(/\/\/.*$/gm, '')
              .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, (lit) => (/^["'`]popstate["'`]$/.test(lit) ? "'popstate'" : '""'));
            const hasExecPopstate = /(?:addEventListener|removeEventListener)\s*\(\s*'popstate'|\bonpopstate\s*=/.test(stripped);
            const hasExecHistory = /\bhistory\.(?:pushState|replaceState)\s*\(/.test(stripped);
            if (!hasExecPopstate && !hasExecHistory) continue;
            const rel = path.relative(absRoot, full).replace(/\\/g, '/');
            const ls = stripped.split(/\r?\n/);
            const sigs = [];
            let firstLine = 1;
            for (let idx = 0; idx < ls.length; idx++) {
              if (/['"]popstate['"]|\bonpopstate\b|\bhistory\.(?:pushState|replaceState)\s*\(/.test(ls[idx])) {
                if (sigs.length === 0) firstLine = idx + 1;
                if (/popstate/.test(ls[idx]) && !sigs.includes('popstate')) sigs.push('popstate');
                if (/pushState/.test(ls[idx]) && !sigs.includes('pushState')) sigs.push('pushState');
                if (/replaceState/.test(ls[idx]) && !sigs.includes('replaceState')) sigs.push('replaceState');
              }
            }
            if (sigs.length > 0) hooks.push(`${rel}:${firstLine} (${sigs.join('+')})`);
          } catch {}
        }
      }
    }
  }
  return hooks.sort();
}

export function inferRecommendedFormSmokeRoutes(scannedFiles, repoRoot, formCandidateEntries = []) {
  const absRoot = path.resolve(repoRoot);
  const formFiles = new Set(formCandidateEntries.map((s) => String(s).split(':')[0]).filter((f) => f && !f.startsWith('...')));
  for (const sf of scannedFiles) {
    if (sf.programmaticTouchRisk || (sf.semanticSurfaceTags || []).includes('form-surface')) formFiles.add(sf.file);
  }
  const formKeywords = [...formFiles].map((f) => path.basename(f, path.extname(f)).toLowerCase().replace(/(?:page|view|screen|modal|dialog|drawer|panel|tab|form|editor)s?$/g, '')).filter((w) => w.length >= 3);

  const scoredPathRoutes = new Map();
  const addPathCandidate = (rawRoute, bonus = 0) => {
    const clean = '/' + String(rawRoute || '').trim().replace(/^\/+|\/+$/g, '');
    if (clean === '/' || clean.length > 40) return;
    if (/^\/(?:api|assets|static|public|ws|socket|auth\/callback|_next|favicon|images|icons)(?:\/|$)/i.test(clean)) return;
    if (/[:*\[\]{}.]/.test(clean)) return;
    const slug = clean.slice(1).toLowerCase();
    const matchesFormName = formKeywords.some((kw) => slug.includes(kw) || kw.includes(slug.replace(/s$/, '')));
    const prev = scoredPathRoutes.get(clean) || 0;
    scoredPathRoutes.set(clean, Math.max(prev, 1 + bonus + (matchesFormName ? 3 : 0)));
  };

  // 1. File-system routes (pages/, app/) excluding components/
  for (const rel of formFiles) {
    const pm = rel.match(/(?:^|\/)(?:pages|app)\/(.+?)\.(?:[jt]sx?|vue|svelte)$/i);
    if (pm && !/components\//i.test(pm[1])) {
      const seg = pm[1].replace(/(?:\/index|^index|\/page|^page)$/i, '');
      if (seg && !/^_|^api\b/i.test(seg)) addPathCandidate('/' + seg, 2);
    }
  }

  // 2. Code pathname routes (works on router=none custom history.pushState SPAs, React Router, and TanStack Router!)
  let repoUsesUrlTabQuery = false;
  const urlTabSlugs = new Set();
  for (const sf of scannedFiles) {
    const full = path.join(absRoot, sf.file);
    if (!fs.existsSync(full)) continue;
    let txt = '';
    try { txt = fs.readFileSync(full, 'utf8'); } catch { continue; }

    for (const m of txt.matchAll(/(?:history\.(?:pushState|replaceState)\s*\([^,\n]+,[^,\n]+,\s*["'`](?:\$\{[^}]+\})?(\/[a-zA-Z0-9/_-]{2,32})["'`]|(?:pathname|currentPath|activePath|routePath)\s*===\s*["'](\/[a-zA-Z0-9/_-]{2,32})["']|\b(?:path|to|href)\s*[:=]\s*["'](\/[a-zA-Z0-9/_-]{2,32})["'])/g)) {
      addPathCandidate(m[1] || m[2] || m[3], formFiles.has(sf.file) ? 2 : 0);
    }
    const fileHasUrlTabParam = /searchParams\.(?:get|set)\s*\(\s*["']tab["']\)|[?&]tab=[a-z0-9_-]/i.test(txt);
    if (fileHasUrlTabParam) {
      repoUsesUrlTabQuery = true;
      for (const tm of txt.matchAll(/(?:[?&]tab=([a-z0-9_-]{2,24})|(?:activeTab|currentTab|tab)\s*===\s*["']([a-z0-9_-]{2,24})["'])/gi)) {
        const slug = (tm[1] || tm[2] || '').toLowerCase();
        if (slug && !['all', 'home', 'overview', 'main', 'default', 'list', 'form', 'group', 'groups', 'modal', 'none'].includes(slug)) {
          urlTabSlugs.add(slug);
        }
      }
    }
  }

  const out = ['/'];
  const rankedPaths = [...scoredPathRoutes.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).map(([r]) => r);
  for (const r of rankedPaths.slice(0, 3)) out.push(r);
  if (repoUsesUrlTabQuery && out.length < 4) {
    for (const slug of [...urlTabSlugs].slice(0, 4 - out.length)) out.push(`/?tab=${slug}`);
  }
  return out.slice(0, 4);
}
