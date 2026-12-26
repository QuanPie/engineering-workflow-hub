/**
 * UX Interaction Guardrails v9.8 self-test suite (Checks 47-55).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function runV98PipelineFrictionSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v98_suite_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'v98@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'V98Test'], { cwd: tmp });

    fs.mkdirSync(path.join(tmp, 'src', 'locales'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'utils'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });

    // [#5] TypeScript i18n export object file (NOT .json!)
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'en.ts'), `export const en = {
  common: {
    cancel: 'Cancel'
  }
} as const;
`);

    // [#8] Passive read-only utility file calling history.replaceState -> MUST NEVER become a false G2 blocker!
    fs.writeFileSync(path.join(tmp, 'src', 'utils', 'appUtils.ts'), `export function cleanUrlHash() {
  window.history.replaceState(null, '', window.location.pathname);
}
export function bindGlobalPop() {
  window.addEventListener('popstate', () => {});
}
`);

    // [#6 & #7] Mutating npm script ("eslint src --fix") paired with read-only sibling ("lint:check") emitting 71 pre-existing warnings in HEAD!
    fs.writeFileSync(path.join(tmp, 'check-lint-warnings.js'), `import fs from 'node:fs';
const s = fs.readFileSync('src/pages/SettingsFormPage.tsx', 'utf8');
const extra = (s.match(/NEW_WARN/g) || []).length;
console.log('0 errors, ' + (71 + extra) + ' warnings');
`);
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v98-app',
      type: 'module',
      scripts: { lint: 'eslint src --fix', 'lint:check': 'node check-lint-warnings.js' },
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' }
    }));

    // [#2, #1, #3] Page with R3 structuralMap defects (multi-field <form onSubmit> without dirty guard + 2-tab switcher without URL sync + w-80 FP rail!)
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'SettingsFormPage.tsx'), `import { useState } from 'react';
export function SettingsFormPage() {
  const [activeTab, setActiveTab] = useState('general');
  return (
    <div className="bg-slate-900 text-slate-100 flex">
      <aside className="w-80">Nav Rail</aside>
      <button type="button" className="bg-slate-700 text-slate-100" onClick={() => setActiveTab('general')}>General</button>
      <button type="button" className="bg-slate-700 text-slate-100" onClick={() => setActiveTab('alerts')}>Alerts</button>
      <form onSubmit={(e) => e.preventDefault()}>
        <input name="displayName" className="text-base bg-slate-800 border border-slate-500" />
        <input name="subtitle" className="text-base bg-slate-800 border border-slate-500" />
        <button type="submit" className="bg-indigo-600 text-white">Save</button>
      </form>
    </div>
  );
}
`);

    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'init-v98'], { cwd: tmp });

    // [Check 47: #5 + #4] --probe records sharedWriteDescriptors (ts-export-object-nested) AND embeds [VERDICT_JSON] in subagentPromptBrief!
    const probe = runJson(['--probe', tmp], tmp);
    assert.ok(probe.profile.sharedWriteDescriptors.some((d) => d.file === 'src/locales/en.ts' && d.format.startsWith('ts-export-object')));
    const scan1 = runJson(['--compact'], tmp);
    assert.ok(scan1.subagentPromptBrief.includes('[VERDICT_JSON]'), 'subagentPromptBrief must embed unified verdict JSON schema');

    // [Check 48: #2] structuralMap R3 risks (FORM_MISSING_DIRTY_EXIT_GUARD & TAB_SWITCHER_MISSING_URL_SYNC) MUST fire as real shard hotspots!
    assert.equal(scan1.summary.ruleCounts.FORM_MISSING_DIRTY_EXIT_GUARD, 1, 'Multi-field form without dirty guard must fire hotspot');
    assert.equal(scan1.summary.ruleCounts.TAB_SWITCHER_MISSING_URL_SYNC, 1, 'Multi-tab switcher without URL sync must fire hotspot');

    // [Check 49: #4 & #9] Unified Verdict Grammar: Mode B submits `outcome: "CONFIRMED_DEFECT"` + `hotspots[]` mixing CONFIRMED_DEFECT & FALSE_POSITIVE,
    // WITH explanation written in `summary` (not `dispositionReason`) AND mentioning JSX `<StatusBadge />` + `"Example rail..."` (zero false placeholder rejection!)
    const vf = path.join(tmp, '.ux', 'verdicts.json');
    fs.mkdirSync(path.dirname(vf), { recursive: true });
    fs.writeFileSync(vf, JSON.stringify({
      verdicts: [{
        file: 'src/pages/SettingsFormPage.tsx',
        outcome: 'CONFIRMED_DEFECT',
        summary: 'Example settings form lacks dirty guard and URL tab sync alongside <StatusBadge /> header',
        hotspots: [
          { rule: 'RIGID_WIDE_PANEL', disposition: 'FALSE_POSITIVE', summary: 'Example desktop settings rail next to <StatusPanel /> intentionally fixed at 320px' },
          { rule: 'FORM_MISSING_DIRTY_EXIT_GUARD', disposition: 'CONFIRMED_DEFECT', summary: 'Two-input settings form discards edits silently' },
          { rule: 'TAB_SWITCHER_MISSING_URL_SYNC', disposition: 'CONFIRMED_DEFECT', summary: 'General/Alerts tabs do not sync to URL' }
        ]
      }]
    }));
    const mbRes = runJson(['--verdicts-file', vf], tmp);
    assert.equal(mbRes.ok, true, 'Unified verdict with summary field & JSX tags must pass validation cleanly');

    // [Check 50: #8] Passive utility file `src/utils/appUtils.ts` was NEVER audited or touched -> Mode B convergence MUST PASS (0 G2 blocker on appUtils.ts)!
    const mbConv = runJson(['--verify-convergence', '--mode', 'audit', '--summary'], tmp);
    assert.equal(mbConv.converged, true, `Read-only utility appUtils.ts must NOT block G2: ${JSON.stringify(mbConv)}`);

    // [Check 51: #1 & #3] `--switch-mode refactor` + `--shard-context shard-1` MUST embed `priorAuditVerdict`, set `fixerActionClass: "MUST_FIX_CONFIRMED_DEFECT"`,
    // AND pre-suppress the Mode B `FALSE_POSITIVE` (`RIGID_WIDE_PANEL`) so Fixer NEVER re-scans it!
    const sw = runJson(['--switch-mode', 'refactor'], tmp);
    assert.equal(sw.ok, true);
    const sctx = runJson(['--shard-context', 'shard-1'], tmp);
    assert.equal(sctx.ok, true);
    assert.ok(sctx.verdictReturnSchema.includes('verdicts'));
    const fCtx = sctx.files.find((f) => f.file === 'src/pages/SettingsFormPage.tsx');
    assert.equal(fCtx.fixerActionClass, 'MUST_FIX_CONFIRMED_DEFECT');
    assert.ok(fCtx.priorAuditVerdict && fCtx.priorAuditVerdict.preSuppressedFpRules.includes('RIGID_WIDE_PANEL'));
    assert.ok(!fCtx.findings.some((fd) => fd.rule === 'RIGID_WIDE_PANEL'), 'Mode B FALSE_POSITIVE must be pre-suppressed in Fixer --shard-context');
    assert.equal(fCtx.findings.length, 2, 'Only the 2 confirmed R3 defects remain in Fixer findings');

    // [Check 52 & 53: #6 Mutating --fix gate protection + #7 Stale snapshot immunity via live HEAD diff!]
    // Corrupt qualityGateBaseline in ledger to stale `{ errorCount: 1, warningCount: 0 }` while real HEAD has `0 errors, 71 warnings`!
    const ledP = path.join(tmp, '.ux', 'audit-ledger.json');
    const led = JSON.parse(fs.readFileSync(ledP, 'utf8'));
    led.qualityGateBaseline = { capturedAt: '2026-01-01T00:00:00Z', headCommitSha: 'stale000', trustedHeadBaseline: false, gates: { 'npm run lint': { errorCount: 1, warningCount: 0 } } };
    fs.writeFileSync(ledP, JSON.stringify(led, null, 2));
    const profP = path.join(tmp, '.ux', 'env-profile.json');
    const prof = JSON.parse(fs.readFileSync(profP, 'utf8'));
    prof.qualityGates = ['npm run lint']; // Points to "node mutating-lint.js --fix"!
    fs.writeFileSync(profP, JSON.stringify(prof, null, 2));

    const gateRes = runJson(['--run-gates'], tmp);
    assert.equal(gateRes.ratchetPass, true, `Live HEAD diff (71 vs 71) must override stale 1err/0warn snapshot: ${JSON.stringify(gateRes)}`);
    assert.equal(gateRes.baselineConsistency, 'LIVE_CONTEMPORANEOUS_HEAD_DIFF');
    const settingsAfterGate = fs.readFileSync(path.join(tmp, 'src', 'pages', 'SettingsFormPage.tsx'), 'utf8');
    assert.equal(gateRes.evaluations[0].effectiveReadOnlyCmd, 'npm run lint:check', '--run-gates MUST redirect mutating lint --fix to read-only lint:check!');

    // [Check 54 & 55: #5 TypeScript export object sharedWriteProposals merge + cross-shard duplicate key auto-dedupe + Mode A convergence!]
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'SettingsFormPage.tsx'), `import { useState, useEffect } from 'react';
export function SettingsFormPage() {
  const [activeTab, setActiveTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'general');
  const [isDirty, setIsDirty] = useState(false);
  useEffect(() => {
    const onBeforeUnload = (e) => { if (isDirty) e.preventDefault(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);
  const switchTab = (next) => { setActiveTab(next); window.history.pushState(null, '', '?tab=' + next); };
  return (
    <div className="bg-slate-900 text-slate-100 flex">
      <aside className="w-80">Nav Rail</aside>
      <button type="button" className="bg-slate-700 text-slate-100" onClick={() => switchTab('general')}>General</button>
      <button type="button" className="bg-slate-700 text-slate-100" onClick={() => switchTab('alerts')}>Alerts</button>
      <form onChange={() => setIsDirty(true)} onSubmit={(e) => { e.preventDefault(); setIsDirty(false); }}>
        <input name="displayName" className="text-base bg-slate-800 border border-slate-500" />
        <input name="subtitle" className="text-base bg-slate-800 border border-slate-500" />
        <button type="submit" className="bg-indigo-600 text-white">Save</button>
      </form>
    </div>
  );
}
`);
    fs.writeFileSync(vf, JSON.stringify({
      sharedWriteProposals: [
        { targetFile: 'src/locales/en.ts', entries: { 'common.cancel': 'Cancel', 'settings.save': 'Save Settings' } },
        { targetFile: 'src/locales/en.ts', entries: { 'settings.save': 'Save Settings', 'settings.alerts': 'Alerts' } }
      ],
      verdicts: [{
        file: 'src/pages/SettingsFormPage.tsx',
        outcome: 'CLEAN',
        modified: true,
        rulesFixed: ['FORM_MISSING_DIRTY_EXIT_GUARD', 'TAB_SWITCHER_MISSING_URL_SYNC'],
        summary: 'Added beforeunload dirty guard and pushState URL tab sync'
      }]
    }));
    const fixCommit = runJson(['--verdicts-file', vf], tmp);
    assert.equal(fixCommit.ok, true);
    assert.ok(fixCommit.sharedWriteReport.deduplicatedKeyCount >= 2, 'Duplicate cross-shard & existing TS keys must auto-dedupe');
    const enTs = fs.readFileSync(path.join(tmp, 'src', 'locales', 'en.ts'), 'utf8');
    assert.ok(enTs.includes('settings:') && enTs.includes("save: 'Save Settings'") && enTs.includes("alerts: 'Alerts'"), `Expected TS nested merge, got:\n${enTs}`);
    assert.equal((enTs.match(/save:/g) || []).length, 1, 'Duplicate key across shards must appear only once in en.ts');

    const finalConv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(finalConv.converged, true, `Expected full Mode A convergence (with appUtils.ts untouched), got ${JSON.stringify(finalConv)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
