/**
 * UX Interaction Guardrails v10.0: Semantic code anchors, framework-idiom FP guards, rolePreset schema & lean semantic signals.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

export function parseLintAndTypeCounts(output, exitCode) {
  const tsErrors = (output.match(/\berror TS\d+:/g) || []).length;
  const eslintM = output.match(/(\d+)\s+errors?,\s+(\d+)\s+warnings?/i);
  const biomeErrM = !eslintM ? output.match(/Found\s+(\d+)\s+errors?/i) : null;
  const biomeWarnM = !eslintM ? output.match(/Found\s+(\d+)\s+warnings?/i) : null;
  const genericWarnLines = (!eslintM && !biomeWarnM) ? (output.match(/^.*\bwarning\b.*$/gim) || []).length : 0;
  let errors = tsErrors + (eslintM ? Number(eslintM[1]) : (biomeErrM ? Number(biomeErrM[1]) : 0));
  const warnings = eslintM ? Number(eslintM[2]) : (biomeWarnM ? Number(biomeWarnM[1]) : genericWarnLines);
  if (exitCode !== 0 && errors === 0) errors = 1;
  return { errorCount: errors, warningCount: warnings, tsErrorCount: tsErrors };
}

export function resolveDirectTypeScriptInvocation(execDir, rootWithNodeModules, effectiveCmd) {
  if (!/\btsc\b/.test(effectiveCmd) || /\bvue-tsc\b/.test(effectiveCmd)) return null;
  const subM = effectiveCmd.match(/(?:--cwd|--dir|-p|--project)\s+([^\s]+)/);
  const subRel = subM ? subM[1].replace(/\/tsconfig\.json$/, '') : '';
  const candidates = [
    subRel ? path.join(rootWithNodeModules, subRel, 'node_modules', 'typescript', 'bin', 'tsc') : null,
    path.join(rootWithNodeModules, 'node_modules', 'typescript', 'bin', 'tsc')
  ].filter(Boolean);
  const tscJs = candidates.find((c) => fs.existsSync(c));
  if (!tscJs) return null;
  const projDir = subRel ? path.join(execDir, subRel) : execDir;
  const tsconfigPath = path.join(projDir, 'tsconfig.json');
  if (!fs.existsSync(tsconfigPath)) return null;
  return { bin: process.execPath, args: [tscJs, '--noEmit', '--pretty', 'false', '-p', tsconfigPath], cwd: projDir };
}


export function findEnclosingComponentName(lines, line1) {
  for (let i = Math.min(lines.length - 1, Math.max(0, line1 - 1)); i >= Math.max(0, line1 - 110); i--) {
    const m = lines[i].match(/(?:export\s+(?:default\s+)?)?(?:function|const|class)\s+([A-Z][A-Za-z0-9_]*)/);
    if (m) return m[1];
  }
  return 'Root';
}

export function normalizeCodePatternForAnchor(snippet) {
  return String(snippet || '')
    .replace(/\bL?\d+[:-]\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
}

export function computeSemanticHotspotAnchor(rule, lines, startLine, snippet) {
  const sym = findEnclosingComponentName(lines, startLine);
  const normPat = normalizeCodePatternForAnchor(snippet);
  const tagM = normPat.match(/^<([A-Za-z][A-Za-z0-9._:-]*)/);
  const tagHead = tagM ? tagM[1] : 'expr';
  const hash6 = crypto.createHash('sha1').update(`${rule}|${sym}|${normPat}`).digest('hex').slice(0, 6);
  return `${rule}@${sym}:${tagHead}#${hash6}`;
}

export function isNativeEmojiOnlyText(rawText) {
  const clean = String(rawText || '').replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').trim();
  if (!clean) return false;
  return /^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s]+$/u.test(clean) &&
    /[\p{Extended_Pictographic}\p{Emoji_Presentation}]/u.test(clean);
}

export function isInitialLoadOrSuspenseSpin(lines, startLine, rawTag) {
  if (/\bfullscreen\b/i.test(rawTag)) return true;
  const preWin = lines.slice(Math.max(0, startLine - 10), startLine).join('\n');
  if (/<Suspense\b[^>]*fallback=/i.test(preWin)) return true;
  if (/\bif\s*\([^)]*(?:isLoading|loading|isPending|isInitializing|!isReady|!initialized|!loaded|!data)[^)]*\)\s*\{?\s*return\b/.test(preWin)) {
    return true;
  }
  if (/(?:isLoading|loading|isPending)\s*&&\s*!(?:data|items|rows|list|record)\b[\s\S]{0,120}$/.test(preWin)) {
    return true;
  }
  const hasOverlaySpinningProp = /\bspinning\s*=/.test(rawTag);
  const isSelfClosingSpin = /\/\s*>$/.test(rawTag.trim());
  if (isSelfClosingSpin && !hasOverlaySpinningProp) {
    const aroundWin = lines.slice(Math.max(0, startLine - 5), Math.min(lines.length, startLine + 3)).join(' ');
    if (/\b(?:min-h-screen|h-screen|h-full|py-(?:12|16|20|24))\b|\b(?:isLoading|isPending|loading)\s*\?/.test(aroundWin)) {
      return true;
    }
  }
  return false;
}

export function isStatelessFilterOrSearchForm(lines, firstFormTagLine, content, baseName) {
  if (/(?:Login|SignIn|SignUp|Register|Auth|Search|Filter)/i.test(baseName)) return true;
  if (firstFormTagLine === null) return false;
  const formStartIdx = Math.max(0, firstFormTagLine - 1);
  let formSlice = '';
  for (let i = formStartIdx; i < Math.min(lines.length, formStartIdx + 55); i++) {
    formSlice += lines[i] + '\n';
    if (/<\/(?:form|Form|a-form|el-form)>/.test(lines[i])) break;
  }
  if (/\blayout=["']inline["']|\brole=["']search["']/i.test(formSlice)) return true;
  const hasWriteMutation = /\b(?:create|update|save|delete|remove|patch|put|post|mutate|mutateAsync|add|edit|insert)\w*\s*\(/i.test(formSlice) ||
    /\b(?:Save|Create|Update|Submit|Confirm|儲存|保存|新增|建立|更新|送出)\b/.test(formSlice);
  if (hasWriteMutation) return false;
  const hasTextarea = /<(?:textarea|TextArea|Textarea|a-textarea)\b/.test(formSlice);
  if (hasTextarea) return false;
  const hasFilterSignal = /\b(?:setFilter|setFilters|onFilter|onSearch|setSearchParams|setQuery|refetch|handleSearch|handleFilter)\b/i.test(formSlice) ||
    /\b(?:Search|Filter|Apply|Reset|Query|搜尋|篩選|查詢|重設)\b/.test(formSlice);
  const fieldNames = [...formSlice.matchAll(/\b(?:name|id)=["']([A-Za-z0-9_.-]+)["']/g)].map((m) => m[1]);
  const filterNamedCount = fieldNames.filter((n) => /(?:search|query|keyword|^q$|filter|status|type|sort|order|date|range|from|to|page|limit|tag|category)/i.test(n)).length;
  if (hasFilterSignal && (fieldNames.length === 0 || filterNamedCount >= Math.ceil(fieldNames.length * 0.5))) return true;
  if (fieldNames.length >= 2 && filterNamedCount === fieldNames.length) return true;
  return false;
}

const VALID_PRIMARY_ROLES = new Set(['admin-governance', 'fast-operator', 'portal-workspace']);
const VALID_DOMAIN_MODES = new Set(['standard-productivity', 'immersive-media', 'personal-utility']);

export function inferProjectRolePreset(sampleFiles = [], existingPreset = null) {
  if (existingPreset && VALID_PRIMARY_ROLES.has(existingPreset.primaryRole) && existingPreset.autoInferred === false) {
    return existingPreset;
  }
  let adminHits = 0, operatorHits = 0, mediaHits = 0, utilityHits = 0;
  for (const fp of sampleFiles.slice(0, 80)) {
    const base = path.basename(fp);
    if (/(?:Admin|Audit|Policy|Permission|Role|Tenant|Approval|Compliance|Governance)/i.test(base)) adminHits += 1;
    if (/(?:Scanner|Queue|Dispatch|Pos|Terminal|Operator|Hotkey|Workbench|Triage|Console)/i.test(base)) operatorHits += 1;
    if (/(?:Player|Video|Audio|Cinema|Gallery|Media|Stream|Canvas|Viewer)/i.test(base)) mediaHits += 1;
    if (/(?:Habit|Journal|Timer|Todo|Note|Bookmark|Personal|Calculator)/i.test(base)) utilityHits += 1;
  }
  let primaryRole = 'portal-workspace';
  if (adminHits >= 2 && adminHits >= operatorHits) primaryRole = 'admin-governance';
  else if (operatorHits >= 2) primaryRole = 'fast-operator';

  let domainMode = 'standard-productivity';
  if (mediaHits >= 2) domainMode = 'immersive-media';
  else if (utilityHits >= 2 && adminHits === 0) domainMode = 'personal-utility';

  const referenceDocs = [`references/role-${primaryRole}.md`];
  if (domainMode === 'immersive-media') referenceDocs.push('references/mode-immersive-media.md');
  else if (domainMode === 'personal-utility') referenceDocs.push('references/mode-personal-utility.md');

  return { primaryRole, domainMode, referenceDocs, autoInferred: true };
}

export function normalizeRolePresetInput(rawRole, currentPreset = null) {
  const slug = String(rawRole || '').trim().toLowerCase();
  const base = currentPreset && typeof currentPreset === 'object' ? { ...currentPreset } : { primaryRole: 'portal-workspace', domainMode: 'standard-productivity' };
  if (VALID_PRIMARY_ROLES.has(slug)) base.primaryRole = slug;
  else if (VALID_DOMAIN_MODES.has(slug)) base.domainMode = slug;
  else return null;
  base.referenceDocs = [`references/role-${base.primaryRole}.md`];
  if (base.domainMode === 'immersive-media') base.referenceDocs.push('references/mode-immersive-media.md');
  else if (base.domainMode === 'personal-utility') base.referenceDocs.push('references/mode-personal-utility.md');
  base.autoInferred = false;
  return base;
}

export function extractFastSemanticSignals(lines) {
  const signals = [];
  for (let i = 0; i < lines.length && signals.length < 10; i++) {
    const ln = lines[i].trim();
    if (/^(?:export\s+(?:default\s+)?function\s+[A-Z]|const\s+\[active|<Form\b|<form\b|<Tabs\b|<Modal\b|<Table\b|useQuery\(|useSWR\(|useSearchParams\()/.test(ln)) {
      signals.push(`L${i + 1}: ${ln.slice(0, 95)}`);
    }
  }
  return signals;
}
