import { SETS, HINTS, isScopedIgnored, isSharedPrimitivePath } from './catalog.js';
import { coalesceHotspots } from './jsx-parser.js';

function scoreEntityBlockAnatomy(blockText, spanLines, itemVars) {
  const withoutBatchCheckboxes = blockText.replace(/<(?:input|Input|a-checkbox)[^>]*type=["']checkbox["'][^>]*>/gi, '');
  if (/<(?:input|textarea|select|form|Input|Select|TextArea|Form|a-input|a-select|a-textarea|a-form)\b/.test(withoutBatchCheckboxes)) {
    return null;
  }
  const hasMedia = /<(?:img|Image|a-image|video|picture)\b|\baspect-(?:video|square|\[)|\bobject-cover\b/i.test(blockText);
  const hasHeading = /<h[1-6]\b|\bfont-(?:semibold|bold)\b|\bline-clamp-\d+\b/.test(blockText);
  const actionOrBadgeCount = (blockText.match(/<(?:button|Button|a-button|Tag|a-tag|Badge|a-badge)\b|\b(?:onClick|@click)=/g) || []).length;
  if (!((hasMedia && hasHeading) || (hasHeading && actionOrBadgeCount >= 2 && spanLines >= 10))) return null;

  const propSet = new Set();
  for (const iv of itemVars) {
    if (!iv) continue;
    const escapedVar = iv.replace(/\$/g, '\\$');
    const propRe = new RegExp(`(?<![A-Za-z0-9_$])${escapedVar}(?:\\?\\.|\\.)([A-Za-z_$][A-Za-z0-9_$]*)`, 'g');
    let pm;
    while ((pm = propRe.exec(blockText)) !== null) {
      const pLower = pm[1].toLowerCase();
      if (!SETS.ignoredEntityProps.has(pLower)) propSet.add(`prop:${pLower}`);
    }
  }
  if (itemVars.length === 0) {
    const genericPropRe = /\b([A-Za-z_$][A-Za-z0-9_$]*)(?:\?\.|\.)([A-Za-z_$][A-Za-z0-9_$]*)/g;
    let gm;
    while ((gm = genericPropRe.exec(blockText)) !== null) {
      const rootLower = gm[1].toLowerCase();
      const fieldLower = gm[2].toLowerCase();
      if (!SETS.ignoredMemberRoots.has(rootLower) && !SETS.ignoredEntityProps.has(fieldLower)) {
        propSet.add(`prop:${fieldLower}`);
      }
    }
  }

  const fnRe = /\b((?:get|format|render|resolve)[A-Z][A-Za-z0-9_]*)\s*\(/g;
  const fnSet = new Set();
  let fm;
  while ((fm = fnRe.exec(blockText)) !== null) fnSet.add(`fn:${fm[1].toLowerCase()}`);

  const allTokens = [...new Set([...propSet, ...fnSet])].sort();
  if (allTokens.length < 2 || (propSet.size < 1 && fnSet.size < 2)) return null;
  return { hasMedia, props: [...propSet].sort(), tokens: allTokens };
}

export function extractEntityCandidates(lines, relPath) {
  if (isSharedPrimitivePath(relPath)) return [];
  const candidates = [];
  const coveredRanges = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const compMatch = line.match(/(?:function\s+([A-Z][A-Za-z0-9_]*(?:Card|Row|Tile|Item)s?)\s*\(|const\s+([A-Z][A-Za-z0-9_]*(?:Card|Row|Tile|Item)s?)\s*(?::[^=]+)?=\s*(?:React\.memo\s*\(\s*)?(?:async\s*)?\()/);
    if (!compMatch) continue;
    const compName = compMatch[1] || compMatch[2];
    if (/(?:Modal|Dialog|Drawer|Form|Skeleton|Empty|Error|Header|Toolbar)s?$/i.test(compName)) continue;

    const openParenCol = line.indexOf('(', compMatch.index);
    if (openParenCol === -1) continue;
    let parenDepth = 0;
    let paramsClosed = false;
    let bodyMode = null;
    let bodyDepth = 0;
    let endIdx = i;

    for (let j = i; j < Math.min(lines.length, i + 160); j++) {
      const seg = lines[j];
      for (let c = j === i ? openParenCol : 0; c < seg.length; c++) {
        const ch = seg[c];
        if (!paramsClosed) {
          if (ch === '(') parenDepth += 1;
          else if (ch === ')' && --parenDepth <= 0) paramsClosed = true;
        } else if (bodyMode === null) {
          if (ch === '{') { bodyMode = 'brace'; bodyDepth = 1; }
          else if (ch === '(' && seg.slice(0, c + 1).includes('=>')) { bodyMode = 'paren'; bodyDepth = 1; }
        } else if (bodyMode === 'brace') {
          if (ch === '{') bodyDepth += 1;
          else if (ch === '}' && --bodyDepth <= 0) { endIdx = j; break; }
        } else if (bodyMode === 'paren') {
          if (ch === '(') bodyDepth += 1;
          else if (ch === ')' && --bodyDepth <= 0) { endIdx = j; break; }
        }
      }
      if (bodyMode !== null && bodyDepth <= 0) break;
    }

    const spanLines = endIdx - i + 1;
    if (spanLines < 8) continue;
    const scored = scoreEntityBlockAnatomy(lines.slice(i, endIdx + 1).join('\n'), spanLines, []);
    if (!scored) continue;
    coveredRanges.push([i, endIdx]);
    candidates.push({ file: relPath, label: compName, startLine: i + 1, endLine: endIdx + 1, ...scored });
  }

  for (let i = 0; i < lines.length; i++) {
    if (coveredRanges.some(([s, e]) => i >= s && i <= e)) continue;
    const line = lines[i];
    const mapMatch = line.match(/\.map\s*\(\s*(?:\(\s*([A-Za-z_$][A-Za-z0-9_$]*)|([A-Za-z_$][A-Za-z0-9_$]*)\s*=>)/);
    const vforMatch = !mapMatch ? line.match(/\bv-for=["']\s*(?:\(\s*([A-Za-z_$][A-Za-z0-9_$]*)|([A-Za-z_$][A-Za-z0-9_$]*))\s+in\s+/) : null;
    if (!mapMatch && !vforMatch) continue;

    const itemVar = mapMatch ? (mapMatch[1] || mapMatch[2]) : (vforMatch[1] || vforMatch[2]);
    let endIdx = i;
    if (mapMatch) {
      let depth = 0;
      for (let j = i; j < Math.min(lines.length, i + 120); j++) {
        const seg = j === i ? lines[j].slice(mapMatch.index) : lines[j];
        for (let c = 0; c < seg.length; c++) {
          if (seg[c] === '(') depth += 1;
          else if (seg[c] === ')' && --depth <= 0) { endIdx = j; break; }
        }
        if (depth <= 0 && j >= i) break;
      }
    } else {
      endIdx = Math.min(lines.length - 1, i + 35);
    }

    const spanLines = endIdx - i + 1;
    if (spanLines < 8) continue;
    const scored = scoreEntityBlockAnatomy(lines.slice(i, endIdx + 1).join('\n'), spanLines, [itemVar]);
    if (!scored) continue;
    candidates.push({ file: relPath, label: `inline-loop(${itemVar})`, startLine: i + 1, endLine: endIdx + 1, ...scored });
  }
  return candidates;
}

export function applyCrossFileEntityClustering(scannedFiles, profile = null) {
  const allCands = [];
  const fileMap = new Map();
  for (const sf of scannedFiles) {
    fileMap.set(sf.file, sf);
    if (!isScopedIgnored(sf.file, 'CROSS_FILE_ENTITY_CARD_DRIFT', profile)) {
      for (const c of (sf.entityCandidates || [])) allCands.push(c);
    }
  }
  if (allCands.length < 2) {
    for (const sf of scannedFiles) { delete sf.rawHits; delete sf.entityCandidates; }
    return [];
  }

  const parent = allCands.map((_, idx) => idx);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

  for (let i = 0; i < allCands.length; i++) {
    for (let j = i + 1; j < allCands.length; j++) {
      if (allCands[i].file === allCands[j].file) continue;
      const propSetB = new Set(allCands[j].props);
      const tokSetB = new Set(allCands[j].tokens);
      const sharedProps = allCands[i].props.filter((p) => propSetB.has(p));
      const sharedToks = allCands[i].tokens.filter((t) => tokSetB.has(t));
      if (sharedProps.length >= 2 || (sharedToks.length >= 2 && allCands[i].hasMedia === allCands[j].hasMedia)) {
        unite(i, j);
      }
    }
  }

  const groups = new Map();
  for (let i = 0; i < allCands.length; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(allCands[i]);
  }

  const rawClusters = [];
  for (const members of groups.values()) {
    const uniqueFiles = [...new Set(members.map((m) => m.file))].sort();
    if (uniqueFiles.length < 2) continue;
    const tokenFileFreq = new Map();
    for (const f of uniqueFiles) {
      const fToks = new Set();
      members.filter((m) => m.file === f).forEach((m) => m.tokens.forEach((t) => fToks.add(t)));
      for (const t of fToks) tokenFileFreq.set(t, (tokenFileFreq.get(t) || 0) + 1);
    }
    const sharedSignature = [...tokenFileFreq.entries()].filter(([, cnt]) => cnt >= 2).map(([t]) => t).sort().slice(0, 8);
    const sortedMembers = [...members].sort((a, b) => (a.file < b.file ? -1 : (a.file > b.file ? 1 : 0)) || (a.startLine - b.startLine));
    rawClusters.push({ uniqueFiles, sharedSignature, sortedMembers });
  }
  rawClusters.sort((a, b) => (a.uniqueFiles[0] < b.uniqueFiles[0] ? -1 : (a.uniqueFiles[0] > b.uniqueFiles[0] ? 1 : 0)));

  const clusters = rawClusters.map((rc, idx) => {
    const clusterId = `entity-cluster-${idx + 1}`;
    const sigLabel = rc.sharedSignature.slice(0, 4).join(', ');
    const mediaFiles = new Set(rc.sortedMembers.filter((m) => m.hasMedia).map((m) => m.file));
    const compactRowFiles = new Set(rc.sortedMembers.filter((m) => !m.hasMedia).map((m) => m.file));
    const isSameDensityDrift = mediaFiles.size >= 2 || compactRowFiles.size >= 2;
    const clusterSeverity = isSameDensityDrift ? 'high' : 'medium';
    const clusterKind = isSameDensityDrift ? 'same-density-card-or-row' : 'cross-density-subprimitive';
    const clusterSnippet = isSameDensityDrift
      ? `Same-density entity card/row shares [${sigLabel}] across ${rc.uniqueFiles.length} files (${clusterId})`
      : `Cross-density entity views (media card vs compact row) share [${sigLabel}] across ${rc.uniqueFiles.length} files (${clusterId})`;
    const clusterHint = isSameDensityDrift ? HINTS.ENTITY_SAME_DENSITY : HINTS.ENTITY_CROSS_DENSITY;

    for (const m of rc.sortedMembers) {
      const sf = fileMap.get(m.file);
      if (!sf) continue;
      sf.rawHits.push({
        startLine: m.startLine,
        endLine: m.endLine,
        stage: 0,
        severity: clusterSeverity,
        batchable: false,
        rule: 'CROSS_FILE_ENTITY_CARD_DRIFT',
        snippet: clusterSnippet,
        fixHint: clusterHint
      });
    }
    return {
      clusterId,
      clusterKind,
      severity: clusterSeverity,
      fileCount: rc.uniqueFiles.length,
      sharedSignature: rc.sharedSignature,
      occurrences: rc.sortedMembers.map((m) => ({
        file: m.file,
        hasMedia: Boolean(m.hasMedia),
        lines: m.startLine === m.endLine ? `${m.startLine}` : `${m.startLine}-${m.endLine}`
      }))
    };
  });

  for (const sf of scannedFiles) {
    sf.hotspots = coalesceHotspots(sf.rawHits);
    delete sf.rawHits;
    delete sf.entityCandidates;
  }
  return clusters;
}
