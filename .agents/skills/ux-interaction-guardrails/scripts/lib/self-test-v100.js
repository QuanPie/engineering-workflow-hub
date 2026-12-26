/**
 * UX Interaction Guardrails v10.0 self-test suite (Checks 64-75): All 11 v9.8 field feedback items end-to-end.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scanFile } from './file-scanner.js';

export function runV100ProductionFeedbackSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v100_suite_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'v100@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'V100Test'], { cwd: tmp });

    fs.mkdirSync(path.join(tmp, 'src', 'locales'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'node_modules', 'typescript', 'bin'), { recursive: true });

    // [#4] Fake local `node_modules/typescript/bin/tsc` that detects real `TS_ERR_TRIGGER` in src/ AND works from detached HEAD worktree!
    fs.writeFileSync(path.join(tmp, '.gitignore'), 'node_modules/\n.ux/\n');
    fs.writeFileSync(path.join(tmp, 'node_modules', 'typescript', 'bin', 'tsc'), `const fs = require('node:fs');
const path = require('node:path');
const pIdx = process.argv.indexOf('-p');
const projFile = pIdx !== -1 ? process.argv[pIdx + 1] : path.join(process.cwd(), 'tsconfig.json');
const root = path.dirname(projFile);
let errs = 0;
for (const fn of fs.readdirSync(path.join(root, 'src', 'pages'))) {
  const txt = fs.readFileSync(path.join(root, 'src', 'pages', fn), 'utf8');
  const hits = (txt.match(/TS_ERR_TRIGGER/g) || []).length;
  for (let i = 0; i < hits; i++) { console.error('src/pages/' + fn + '(1,1): error TS2322: Type mismatch'); errs += 1; }
}
process.exit(errs > 0 ? 2 : 0);
`);
    fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v100-app',
      type: 'module',
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', antd: '^5.22.0' }
    }));

    // [#8] Symmetric bilingual TypeScript locale files (en.ts + zh.ts)
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'en.ts'), "export const en = { common: { ok: 'OK' } } as const;\n");
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'zh.ts'), "export const zh = { common: { ok: '確定' } } as const;\n");

    // [#1 & #2] IdiomCleanAdminPage.tsx:
    //  - Initial-load early-return <Spin /> (0 FP!)
    //  - AntD token.colorError & token.colorSuccess (0 FP!)
    //  - Stateless filter/search <Form layout="inline"> on AdminOrdersPage (0 FORM_MISSING_DIRTY_EXIT_GUARD FP!)
    //  - Tailwind gradient `bg-gradient-to-r from-indigo-600 to-violet-600 text-white` (0 contrast FP!)
    //  - Multi-layer chip `bg-indigo-50` -> `bg-indigo-100/80 text-indigo-800` (0 contrast FP!)
    //  - Pure emoji badge `<span className="text-slate-300">🔥</span>` (0 contrast FP!)
    //  - Dynamic CSS-Module background `className={styles.heroBanner}` -> honest DEGRADED_REQUIRES_DOM (0 fake static ratio!)
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'AdminGovernancePage.tsx'), `import { Spin, Form, theme } from 'antd';
import styles from './Admin.module.css';
export function AdminGovernancePage({ isLoading, data, setFilters }) {
  const { token } = theme.useToken();
  if (isLoading && !data) return <div className="min-h-screen"><Spin /></div>;
  return (
    <main className="bg-white text-slate-900 p-6">
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white p-4 rounded-xl">Gradient Banner</div>
      <div className="bg-indigo-50 p-2 rounded"><span className="bg-indigo-100/80 text-indigo-800 px-2 py-0.5 rounded">Layered Chip</span></div>
      <span className="text-slate-300">🔥</span>
      <span style={{ color: token.colorError }}>Error Status</span>
      <div className={styles.heroBanner}><span className="text-white">CSS Module Dynamic Surface</span></div>
      <Form layout="inline" onFinish={(v) => setFilters(v)}>
        <input name="keyword" aria-label="Keyword" className="text-base bg-white border border-slate-400" />
        <input name="status" aria-label="Status" className="text-base bg-white border border-slate-400" />
        <button type="submit" className="bg-indigo-600 text-white px-3 py-1">Search</button>
      </Form>
    </main>
  );
}
`);

    // [#3, #5, #6, #7, #11] AuditTargetPage.tsx: has 1 intentional rail (NOT_A_DEFECT), 1 deferred legacy panel (DEFERRED_OUT_OF_SCOPE), and 1 real defect (CONFIRMED_DEFECT)!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), `import { useState } from 'react';
export function AuditPolicyEditorPage() {
  const [activeTab, setActiveTab] = useState('rules');
  return (
    <main className="bg-white text-slate-900 p-6">
      <aside className="w-80 border-r border-slate-300">Governance Rail</aside>
      <button type="button" className="bg-white border border-slate-300 text-slate-800" onClick={() => setActiveTab('rules')}>Rules</button>
      <button type="button" className="bg-white border border-slate-300 text-slate-800" onClick={() => setActiveTab('history')}>History</button>
      <p className="text-slate-300">Unreadable daytime helper text</p>
    </main>
  );
}
`);

    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'init-v100'], { cwd: tmp });

    // [Check 64 & 74: #10 rolePreset schema + #1/#2 zero FP on framework idioms & honest DEGRADED_REQUIRES_DOM]
    const probe = runJson(['--probe', tmp], tmp);
    assert.equal(probe.profile.rolePreset.primaryRole, 'admin-governance', 'Expected admin-governance rolePreset auto-inference');
    const roleSet = runJson(['--role-preset', 'fast-operator'], tmp);
    assert.equal(roleSet.rolePreset.primaryRole, 'fast-operator');
    assert.equal(roleSet.rolePreset.autoInferred, false);

    const idiomScan = scanFile(path.join(tmp, 'src', 'pages', 'AdminGovernancePage.tsx'), tmp, probe.profile);
    assert.equal(idiomScan.hotspots.length, 0, `Expected 0 FP on framework idioms, got ${JSON.stringify(idiomScan.hotspots)}`);
    assert.equal(idiomScan.r6DegradedRequiresDom, true, 'CSS Module dynamic background must honestly flag r6DegradedRequiresDom');

    // [Check 65 & 66 & 68: #3 Semantic anchors, #5 3-way NOT_A_DEFECT vs DEFERRED_OUT_OF_SCOPE vs CONFIRMED_DEFECT, #8 Disk-backed shard-verdicts-*.json]
    runJson(['--start-session'], tmp);
    const targetScan = scanFile(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), tmp, probe.profile);
    const railAnchor = targetScan.hotspots.find((h) => h.rule === 'RIGID_WIDE_PANEL')?.anchor;
    const textAnchor = targetScan.hotspots.find((h) => h.rule === 'THEME_LOW_CONTRAST_TEXT')?.anchor;
    assert.ok(railAnchor && railAnchor.startsWith('RIGID_WIDE_PANEL@AuditPolicyEditorPage:aside#'));

    // Shard-1 writes disk-backed `.ux/shard-verdicts-shard-1.json` AND Shard-2 writes `.ux/shard-verdicts-shard-2.json`
    // Notice AdminGovernancePage is marked outcome="CONFIRMED_DEFECT" by mistake even though its only hotspot is NOT_A_DEFECT -> [#5] must auto-normalize and NOT block G3!
    fs.writeFileSync(path.join(tmp, '.ux', 'shard-verdicts-shard-1.json'), JSON.stringify({
      verdicts: [{
        file: 'src/pages/AdminGovernancePage.tsx',
        outcome: 'CONFIRMED_DEFECT',
        summary: 'Intentional layout reviewed',
        hotspots: [{ rule: 'RIGID_WIDE_PANEL', disposition: 'NOT_A_DEFECT', reason: 'No rigid panel; verifying auto-normalization when zero confirmed hotspots exist' }]
      }]
    }));
    fs.writeFileSync(path.join(tmp, '.ux', 'shard-verdicts-shard-2.json'), JSON.stringify({
      verdicts: [{
        file: 'src/pages/AuditPolicyEditorPage.tsx',
        outcome: 'CONFIRMED_DEFECT',
        summary: 'Daytime helper text is 1.49:1; rail is intentional; tab URL sync deferred out of scope',
        hotspots: [
          { rule: 'RIGID_WIDE_PANEL', anchor: railAnchor, disposition: 'NOT_A_DEFECT', reason: 'Intentional 320px desktop governance sidebar' },
          { rule: 'TAB_SWITCHER_MISSING_URL_SYNC', disposition: 'DEFERRED_OUT_OF_SCOPE', reason: 'Router refactor scheduled for next sprint backlog' },
          { rule: 'THEME_LOW_CONTRAST_TEXT', anchor: textAnchor, pattern: '<p className="text-slate-300">', disposition: 'CONFIRMED_DEFECT', reason: 'Daytime text-slate-300 on bg-white fails at 1.49:1' }
        ]
      }]
    }));
    const mergedB = runJson(['--merge-shard-verdicts'], tmp);
    assert.equal(mergedB.ok, true);
    assert.equal(runJson(['--verify-convergence', '--mode', 'audit', '--summary'], tmp).converged, true);

    // [Check 70 & 75: #7 Auto-generated fixerDispatches prompts + #11 Clean semantic-only AdminGovernancePage pruned from Mode A shards & defectSpecs injected!]
    // Insert 8 comment lines at top of AuditPolicyEditorPage.tsx BEFORE switching/context to prove [#3] semantic anchor survives line drift!
    const origEditor = fs.readFileSync(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), 'utf8');
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), '// drift1\n// drift2\n// drift3\n// drift4\n// drift5\n' + origEditor);

    const sw = runJson(['--switch-mode', 'refactor'], tmp);
    assert.equal(sw.ok, true);
    assert.equal(sw.pinnedShardCount, 1, 'Clean AdminGovernancePage must be pruned from Mode A Fixer shards (#11)');
    assert.ok(Array.isArray(sw.fixerDispatches) && sw.fixerDispatches[0].readySubagentPrompt.includes('SKIP NOT_A_DEFECT=[RIGID_WIDE_PANEL]'));
    assert.ok(sw.fixerDispatches[0].readySubagentPrompt.includes('SKIP DEFERRED=[TAB_SWITCHER_MISSING_URL_SYNC]'));

    const sctx = runJson(['--shard-context', sw.shards[0].shardId], tmp);
    const edCtx = sctx.files.find((f) => f.file === 'src/pages/AuditPolicyEditorPage.tsx');
    assert.deepEqual(edCtx.priorAuditVerdict.notADefectRules, ['RIGID_WIDE_PANEL']);
    assert.deepEqual(edCtx.priorAuditVerdict.deferredOutOfScopeRules, ['TAB_SWITCHER_MISSING_URL_SYNC']);
    assert.equal(edCtx.defectSpecs[0].resolvedLine, 14, 'Semantic anchor must track drifted line 9 -> line 14 automatically (#3)!');

    // [Check 67: #4 Direct `tsc --noEmit` catches 2 real TS errors even when dirty working tree runs against clean HEAD worktree!]
    fs.appendFileSync(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), '// TS_ERR_TRIGGER TS_ERR_TRIGGER\n');
    let tscBlocked = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--run-gates'], { cwd: tmp, stdio: 'pipe' });
    } catch (e) {
      tscBlocked = true;
      const gOut = JSON.parse(e.stdout.toString());
      assert.equal(gOut.evaluations[0].current.errors, 2, 'Direct tsc must detect exact 2 TS errors');
      assert.equal(gOut.evaluations[0].headBaseline.errors, 0, 'Detached HEAD worktree must measure 0 errors in HEAD without contamination');
    }
    assert.equal(tscBlocked, true, '--run-gates must block on real tsc errors');

    // [Check 69: #6 Judge prescribedFix fast-path + --verify-fix MUST succeed even while DEFERRED TAB_SWITCHER_MISSING_URL_SYNC & NOT_A_DEFECT w-80 remain in file!]
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), origEditor);
    runJson(['--verdicts-file', JSON.stringify({
      prescribedFixes: [{
        file: 'src/pages/AuditPolicyEditorPage.tsx',
        rule: 'THEME_LOW_CONTRAST_TEXT',
        targetSnippet: 'text-slate-300',
        replacementSnippet: 'text-slate-700',
        rationale: 'Raise daytime helper copy to 10.0:1 text-slate-700'
      }]
    })], tmp);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'AuditPolicyEditorPage.tsx'), origEditor.replace('text-slate-300', 'text-slate-700'));
    const vfScoped = runJson(['--verify-fix', 'src/pages/AuditPolicyEditorPage.tsx'], tmp);
    assert.equal(vfScoped.staticFixClean, true, 'Pre-existing DEFERRED & NOT_A_DEFECT hotspots must NOT block --verify-fix (#6)!');

    // [Check 71 & 72: #8 Asymmetric locale key ("action.start" added ONLY to en.ts, missing in zh.ts) MUST trigger G5_I18N_LOCALE_ASYMMETRY!]
    fs.writeFileSync(path.join(tmp, '.ux', 'shard-verdicts-shard-1.json'), JSON.stringify({
      sharedWriteProposals: [{ targetFile: 'src/locales/en.ts', entries: { 'action.start': 'Start' } }],
      verdicts: [{ file: 'src/pages/AuditPolicyEditorPage.tsx', outcome: 'CLEAN', modified: true, rulesFixed: ['THEME_LOW_CONTRAST_TEXT'], summary: 'Applied prescribed text-slate-700 fix' }]
    }));
    fs.rmSync(path.join(tmp, '.ux', 'shard-verdicts-shard-2.json'), { force: true });
    const asymApply = runJson(['--merge-shard-verdicts'], tmp);
    assert.ok(asymApply.localeSymmetryWarning && !asymApply.localeSymmetryWarning.symmetric, 'Asymmetric en.ts vs zh.ts must emit localeSymmetryWarning');
    let g5Blocked = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--verify-convergence', '--mode', 'refactor', '--summary'], { cwd: tmp, stdio: 'pipe' });
    } catch (e) {
      g5Blocked = JSON.parse(e.stdout.toString()).blockingGates.some((g) => g.startsWith('G5_I18N_LOCALE_ASYMMETRY'));
    }
    assert.equal(g5Blocked, true, 'G5_I18N_LOCALE_ASYMMETRY must block convergence when zh.ts misses action.start');

    // Add missing zh.ts key + [Check 73: #9 Lead direct fix `--lead-fix` on AdminGovernancePage.tsx without triggering G2 modified-after-signoff!]
    fs.writeFileSync(path.join(tmp, '.ux', 'shard-verdicts-shard-1.json'), JSON.stringify({
      sharedWriteProposals: [{ targetFile: 'src/locales/zh.ts', entries: { 'action.start': '開始' } }],
      verdicts: [{ file: 'src/pages/AuditPolicyEditorPage.tsx', outcome: 'CLEAN', modified: true, summary: 'Synced zh.ts locale key' }]
    }));
    assert.equal(runJson(['--merge-shard-verdicts'], tmp).ok, true);

    const admPath = path.join(tmp, 'src', 'pages', 'AdminGovernancePage.tsx');
    fs.writeFileSync(admPath, fs.readFileSync(admPath, 'utf8').replace('border-slate-400', 'border-slate-500'));
    const leadRes = runJson(['--lead-fix', 'src/pages/AdminGovernancePage.tsx', '--notes', 'Lead direct comment polish'], tmp);
    assert.equal(leadRes.ok, true, '--lead-fix must stamp Lead direct edit without G2 modified-after-signoff');

    const finalConv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(finalConv.converged, true, `Expected full v10.0 convergence after G5 sync & --lead-fix, got ${JSON.stringify(finalConv)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
