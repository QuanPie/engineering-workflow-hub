import crypto from 'node:crypto';
import { HINTS } from './catalog.js';

export function runLineAndSurfaceProbes(ctx) {
  const {
    content, lines, relPath, baseName, profile,
    fileHasResizeObserver, fileHasUrlSync, fileHasExitGuard, fileMentionsError,
    firstFormTagLine, editableFormControlCount,
    nonLoopPrimaryCtas, jargonTriggerLines, entityCandidates,
    structuralSignals, pushHit
  } = ctx;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lno = i + 1;
    if (/\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/.test(line)) {
      pushHit({ startLine: lno, endLine: lno, stage: 1, severity: 'high', batchable: false, rule: 'BLOCKING_NATIVE_DIALOG', snippet: line.trim().slice(0, 115), fixHint: HINTS.BLOCKING_NATIVE_DIALOG });
    }
    if (/\bsetInterval\s*\(/.test(line)) {
      const pollWin = lines.slice(i, Math.min(lines.length, i + 7)).join('\n');
      if (/\b(?:fetch|axios|refetch|invalidateQueries)\b/.test(pollWin) && /,\s*([1-9]\d{1,2}|1\d{3})\s*\)/.test(pollWin)) {
        pushHit({ startLine: lno, endLine: Math.min(lines.length, lno + 5), stage: 1, severity: 'medium', batchable: false, rule: 'AGGRESSIVE_POLLING_INTERVAL', snippet: line.trim().slice(0, 115), fixHint: HINTS.AGGRESSIVE_POLLING_INTERVAL });
      }
    }
    if (!fileHasResizeObserver && !/(?:ContextMenu|Tooltip|Popover|Dropdown)/i.test(baseName)) {
      const isVirtualOrGrid = /\b(?:useVirtualizer|useWindowVirtualizer|VirtualList)\b|gridTemplateColumns\s*:[^\n]*repeat\(/.test(line);
      const isStatefulViewportSnap = /\b(?:innerWidth|innerHeight|clientWidth)\b/.test(line) && /\b(?:useState|useMemo|useRef|const\s+\[|const\s+[A-Za-z0-9_$]+\s*=)\b/.test(line);
      if (isVirtualOrGrid || isStatefulViewportSnap) structuralSignals.unobservedDynamicLayouts.push(`${relPath}:${lno} (${line.trim().slice(0, 70)})`);
    }
    if (/\b(?:activeTab|currentTab|selectedTab|activeView|currentView|viewTab|pageTab|setActiveTab|setCurrentTab)\b/.test(line) &&
        /\b(?:useState|ref|use[A-Z][A-Za-z0-9_]*Store|create)\b/.test(line)) {
      structuralSignals.tabAndViewSwitchers.push(`${relPath}:${lno} (localUrlSync=${fileHasUrlSync})`);
    }
    if (/\b(?:useQuery|useInfiniteQuery|useSWR|useAsyncData)\s*\(/.test(line)) {
      structuralSignals.asyncDataViews.push(`${relPath}:${lno} (mentionsErrorInFile=${fileMentionsError})`);
      if (!fileMentionsError) {
        pushHit({ startLine: lno, endLine: lno, stage: 1, severity: 'medium', batchable: false, rule: 'QUERY_MISSING_ERROR_STATE', snippet: line.trim().slice(0, 115), fixHint: HINTS.QUERY_MISSING_ERROR_STATE });
      }
    }
  }

  if (firstFormTagLine !== null && editableFormControlCount >= 2) {
    structuralSignals.formsAndDirtyCandidates.push(`${relPath}:${firstFormTagLine} (controls=${editableFormControlCount}, localExitGuard=${fileHasExitGuard})`);
  }

  const branchBuckets = new Map();
  for (const p of nonLoopPrimaryCtas) {
    if (!branchBuckets.has(p.branchKey)) branchBuckets.set(p.branchKey, []);
    branchBuckets.get(p.branchKey).push(p);
  }
  for (const group of branchBuckets.values()) {
    if (group.length >= 2) {
      for (const p of group) {
        pushHit({
          startLine: p.startLine, endLine: p.endLine, stage: 2, severity: 'medium', batchable: false, rule: 'MULTI_PRIMARY_CTA', snippet: p.snippet,
          fixHint: `Found ${group.length} concurrent solid Primary CTAs in same render branch; keep <=1 Primary per region and demote secondary/delete actions.`
        });
      }
    }
  }

  if (jargonTriggerLines.length >= 5) {
    pushHit({
      startLine: jargonTriggerLines[0], endLine: jargonTriggerLines[0], stage: 2, severity: 'medium', batchable: false, rule: 'JARGON_ICON_OVERFLOW',
      snippet: `${jargonTriggerLines.length} info/? triggers in file (lines ${jargonTriggerLines.slice(0, 6).join(', ')})`,
      fixHint: HINTS.JARGON_ICON_OVERFLOW
    });
  }

  const softCap = profile.componentLinesSoftCap || profile.maxComponentLines || 400;
  const hardCap = profile.componentLinesHardCap || 700;
  let lineCapGuard = null;
  if (lines.length > hardCap) lineCapGuard = `${relPath} (${lines.length} > ${hardCap} repo hard cap: split sub-components during Mode A edits)`;
  else if (lines.length > softCap) lineCapGuard = `${relPath} (${lines.length} > ${softCap} soft cap; hard=${hardCap})`;

  for (const ec of entityCandidates) structuralSignals.entityRenderers.push(`${relPath}:${ec.startLine}-${ec.endLine} (${ec.label})`);

  const fileHash = crypto.createHash('sha1').update(content).digest('hex').slice(0, 12);
  const semanticSurfaceTags = [];
  if (/(?:^|\/)(?:pages|routes|views|screens|app)\//i.test(relPath) || /(?:Page|View|Screen|TabView|Modal|Dialog|Drawer|Sidebar|Toolbar|Panel|Form|Editor|Workspace)\.(?:[jt]sx?|vue|svelte|html)$/i.test(baseName)) {
    semanticSurfaceTags.push('route-or-view');
  }
  if (structuralSignals.entityRenderers.length > 0) semanticSurfaceTags.push('entity-renderer');
  if (structuralSignals.tabAndViewSwitchers.length > 0) semanticSurfaceTags.push('tab-switcher');
  if (structuralSignals.formsAndDirtyCandidates.length > 0) semanticSurfaceTags.push('form-surface');
  if (structuralSignals.asyncDataViews.length > 0) semanticSurfaceTags.push('async-data');
  if (structuralSignals.unobservedDynamicLayouts.length > 0) semanticSurfaceTags.push('dynamic-layout');
  if (semanticSurfaceTags.length === 0 && /\b(?:onClick|@click|onSubmit|useState|useReducer|useSearchParams|popstate|pushState|replaceState|fetch)\b/.test(content)) {
    semanticSurfaceTags.push('interactive-component');
  }

  return {
    fileHash,
    requiresSemanticAudit: semanticSurfaceTags.length > 0,
    semanticSurfaceTags,
    lineCapGuard
  };
}
