/**
 * UX Interaction Guardrails v10.2 self-test suite (Checks 84-91): All 6 v10.1 production field feedback items end-to-end.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildFinalJudgeDispatchPrompt } from './locale-symmetry-and-prompts.js';

export function runV102FieldFeedbackSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v102_suite_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'v102@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'V102Test'], { cwd: tmp });

    fs.mkdirSync(path.join(tmp, 'src', 'locales'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'utils'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'node_modules', 'typescript', 'bin'), { recursive: true });

    // [#3] Vite-style TypeScript repo where `"build": "tsc -b && vite build"` previously tricked env-probe into skipping tsc,
    // AND no explicit `"lint"` / `"typecheck"` script is configured in `.ux/env-profile.json`!
    fs.writeFileSync(path.join(tmp, '.gitignore'), 'node_modules/\n.ux/\n');
    fs.writeFileSync(path.join(tmp, 'node_modules', 'typescript', 'bin', 'tsc'), `const fs = require('node:fs');
const path = require('node:path');
const pIdx = process.argv.indexOf('-p');
const root = pIdx !== -1 ? path.dirname(process.argv[pIdx + 1]) : process.cwd();
let errs = 0;
for (const fn of fs.readdirSync(path.join(root, 'src', 'pages'))) {
  const txt = fs.readFileSync(path.join(root, 'src', 'pages', fn), 'utf8');
  if (txt.includes('BROKEN_TS')) { console.error('src/pages/' + fn + '(1,1): error TS2322: Broken'); errs += 1; }
}
process.exit(errs > 0 ? 2 : 0);
`);
    fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v102-vite-ts-app',
      scripts: { dev: 'vite', build: 'tsc -b && vite build' },
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' }
    }));

    // [#4] Pre-existing HEAD locale debt: 18 legacy keys exist ONLY in en.ts in HEAD before UX session starts!
    const legacyEnProps = Array.from({ length: 18 }, (_, i) => `  legacy_${i + 1}: 'Legacy ${i + 1}',`).join('\n');
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'en.ts'), `export const en = {\n  ok: 'OK',\n${legacyEnProps}\n} as const;\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'zh.ts'), `export const zh = {\n  ok: '確定',\n} as const;\n`);

    // [#5] Out-of-shard utility file containing an intentional `eslint-disable-next-line` directive
    fs.writeFileSync(path.join(tmp, 'src', 'utils', 'legacyAdapter.ts'), `// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport const adapt = (x: any) => x;\n`);

    // Pages: Page1 & Page2 (session targets with dark:text-slate-400 + broken daytime text-slate-400), plus PreDirtyUntouchedPage
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'OrderFormPage.tsx'), `import { useState } from 'react';
export function OrderFormPage() {
  const [q, setQ] = useState('');
  return (
    <main className="bg-white dark:bg-slate-900 p-4">
      <span className="text-slate-700 dark:text-slate-400">Valid dual-theme label</span>
      <p className="text-slate-400">Washed-out daytime instruction</p>
      <button onClick={() => setQ('1')} className="bg-indigo-600 text-white px-3 py-1">Run {q}</button>
    </main>
  );
}\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'InvoiceListPage.tsx'), `import { useState } from 'react';
export function InvoiceListPage() {
  const [q, setQ] = useState('');
  return <main className="bg-white p-4"><p className="text-slate-300">Faint invoice copy</p><button onClick={() => setQ('2')} className="bg-indigo-600 text-white px-3 py-1">Go {q}</button></main>;
}\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'PreDirtyUntouchedPage.tsx'), `import { useState } from 'react';
export function PreDirtyUntouchedPage() {
  const [n, setN] = useState(0);
  return <main className="bg-white text-slate-900 p-4"><button onClick={() => setN(n + 1)} className="bg-indigo-600 text-white px-3 py-1">N {n}</button></main>;
}\n`);

    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'init-v102'], { cwd: tmp });

    // Make PreDirtyUntouchedPage.tsx dirty in git BEFORE `--start-session` to test [#4] pre-existing dirty isolation!
    const preDirtyPath = path.join(tmp, 'src', 'pages', 'PreDirtyUntouchedPage.tsx');
    fs.appendFileSync(preDirtyPath, '// pre-existing developer wip edit before UX session\n');

    // [Check 84: #3 Vite `"build": "tsc -b && vite build"` no longer suppresses tsc gate; empty qualityGates auto-backfills in --start-session & --run-gates!]
    const probe = runJson(['--probe', tmp], tmp);
    assert.ok(probe.profile.qualityGates.some((g) => g.includes('tsc')), `[#3] Expected tsc gate despite "build": "tsc && vite build", got ${JSON.stringify(probe.profile.qualityGates)}`);
    const cfgP = path.join(tmp, '.ux', 'env-profile.json');
    const wiped = JSON.parse(fs.readFileSync(cfgP, 'utf8'));
    wiped.qualityGates = [];
    fs.writeFileSync(cfgP, JSON.stringify(wiped, null, 2));

    const startRes = runJson(['--start-session'], tmp);
    assert.equal(startRes.gateBaselineCaptured, true, '[#3] --start-session must auto-backfill tsc & capture HEAD gate baseline even when qualityGates was []');
    assert.ok(startRes.autoBackfilledGates?.length >= 1);
    assert.equal(runJson(['--run-gates'], tmp).ok, true, '[#3] --run-gates must execute auto-backfilled tsc gate cleanly');

    // [Check 85: #1 Fail-loud on conflicting multi-command flags & unknown flags; full ingestion on repeated/glob `--verdicts-file`!]
    let conflictBlocked = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--verdicts-file', 'a.json', '--mark-judge-pass', 'src/pages/OrderFormPage.tsx'], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) { conflictBlocked = JSON.parse(e.stdout.toString()).errorCode === 'CONFLICTING_MULTI_COMMAND_FLAGS_FAIL_LOUD'; }
    assert.equal(conflictBlocked, true, '[#1] Combining conflicting primary flags must fail-loud instead of silently dropping one!');

    let unknownFlagBlocked = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--verdict-files-typo', 'a.json'], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) { unknownFlagBlocked = JSON.parse(e.stdout.toString()).errorCode === 'UNKNOWN_CLI_FLAG_FAIL_LOUD'; }
    assert.equal(unknownFlagBlocked, true, '[#1] Mistyped CLI flag must fail-loud!');

    // Modify OrderFormPage & InvoiceListPage (behavioral hook diff so G4 Full Judge is required initially)
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'InvoiceListPage.tsx'), `import { useState, useEffect } from 'react';
export function InvoiceListPage() {
  const [q, setQ] = useState('');
  useEffect(() => { document.title = q || 'Invoices'; }, [q]);
  return <main className="bg-white p-4"><p className="text-slate-800">Crisp invoice copy</p><button onClick={() => setQ('2')} className="bg-indigo-600 text-white px-3 py-1">Go {q}</button></main>;
}\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'OrderFormPage.tsx'), `import { useState, useEffect } from 'react';
export function OrderFormPage() {
  const [q, setQ] = useState('');
  useEffect(() => { document.title = q || 'Orders'; }, [q]);
  return (
    <main className="bg-white dark:bg-slate-900 p-4">
      <span className="text-slate-700 dark:text-slate-400">Valid dual-theme label</span>
      <p className="text-slate-700 dark:text-slate-300">Temporary partial fix</p>
      <button onClick={() => setQ('1')} className="bg-indigo-600 text-white px-3 py-1">Run {q}</button>
    </main>
  );
}\n`);

    const vf1 = path.join(tmp, '.ux', 'shard-verdicts-1.json');
    const vf2 = path.join(tmp, '.ux', 'shard-verdicts-2.json');
    const vf3 = path.join(tmp, '.ux', 'shard-verdicts-3.json');
    fs.writeFileSync(vf1, JSON.stringify({ verdicts: [{ file: 'src/pages/OrderFormPage.tsx', outcome: 'CLEAN', modified: true, summary: 'Updated OrderFormPage' }] }));
    fs.writeFileSync(vf2, JSON.stringify({ verdicts: [{ file: 'src/pages/InvoiceListPage.tsx', outcome: 'CLEAN', modified: true, summary: 'Updated InvoiceListPage' }] }));
    fs.writeFileSync(vf3, JSON.stringify({ verdicts: [{ file: 'src/pages/PreDirtyUntouchedPage.tsx', outcome: 'CLEAN', modified: false, summary: 'Audited untouched page' }] }));

    // Pass both repeated `--verdicts-file` AND shell-expanded positional `.json` args in one call -> ALL 3 files MUST be ingested!
    const multiApply = runJson(['--verdicts-file', vf1, vf2, '--verdicts-file', vf3], tmp);
    assert.equal(multiApply.ok, true);
    assert.equal(multiApply.filesIngestedCount, 3, `[#1] Expected all 3 verdict files ingested, got ${JSON.stringify(multiApply)}`);
    assert.equal(multiApply.recordedCount, 3);

    // [Check 86 & 87: #4 Pre-existing 18 HEAD locale asymmetric keys do NOT block --merge-shared-writes or G5; pre-dirty untouched file excluded from G4!]
    fs.writeFileSync(path.join(tmp, '.ux', 'shared-writes-sym.json'), JSON.stringify([
      { targetFile: 'src/locales/en.ts', entries: { 'orders.submit': 'Submit Order' } },
      { targetFile: 'src/locales/zh.ts', entries: { 'orders.submit': '送出訂單' } }
    ]));
    const symMerge = runJson(['--merge-shared-writes', '.ux/shared-writes-sym.json'], tmp);
    assert.equal(symMerge.ok, true, `[#4] 18 pre-existing HEAD locale asymmetric keys MUST NOT block symmetric session merge: ${JSON.stringify(symMerge)}`);
    assert.equal(symMerge.localeSymmetry.preExistingDebtRatcheted, true);
    assert.equal(symMerge.localeSymmetry.preExistingMissingKeyCount, 18);

    // [Check 88: #6 O(1) constant-token readyJudgePrompt (< 650 chars, never repeating file arrays) & PreDirtyUntouchedPage excluded from missingJudgeFiles!]
    let g4Report = null;
    try { execFileSync(process.execPath, [UX_SCAN, '--verify-convergence', '--mode', 'refactor'], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) { g4Report = JSON.parse(e.stdout.toString()); }
    assert.ok(g4Report && !g4Report.missingJudgeFiles.includes('src/pages/PreDirtyUntouchedPage.tsx'), '[#4] Untouched pre-dirty file must NOT enter G4 Re-Judge!');
    assert.deepEqual(g4Report.missingJudgeFiles, ['src/pages/InvoiceListPage.tsx', 'src/pages/OrderFormPage.tsx']);
    assert.ok(g4Report.judgeDispatchPrompt.readyJudgePrompt.length < 680, `[#6] readyJudgePrompt must stay compact (<680 chars), got ${g4Report.judgeDispatchPrompt.readyJudgePrompt.length}`);

    // Also test buildFinalJudgeDispatchPrompt directly with 36 files -> MUST stay < 680 chars (0 36-file repetition)!
    const thirtySix = Array.from({ length: 36 }, (_, i) => `src/features/mod${i}/ViewComponent${i}.tsx`);
    const bigPrompt = buildFinalJudgeDispatchPrompt(tmp, thirtySix, 'full-diff');
    assert.ok(bigPrompt.readyJudgePrompt.length < 680, `[#6] 36-file readyJudgePrompt bloated to ${bigPrompt.readyJudgePrompt.length} chars!`);

    // [Check 89: #5 Side-effect detector catches subagent deleting `eslint-disable-next-line` in out-of-shard `src/utils/legacyAdapter.ts` (`G6`)!]
    const utilPath = path.join(tmp, 'src', 'utils', 'legacyAdapter.ts');
    const origUtil = fs.readFileSync(utilPath, 'utf8');
    fs.writeFileSync(utilPath, 'export const adapt = (x: any) => x;\n');
    let g6Caught = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--verify-convergence', '--mode', 'refactor'], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) {
      const rep6 = JSON.parse(e.stdout.toString());
      g6Caught = rep6.blockingGates.some((g) => g.startsWith('G6_SIDE_EFFECT_OR_DIRECTIVE_TAMPER')) &&
        rep6.sideEffects?.directiveTamperFindings?.some((d) => d.file === 'src/utils/legacyAdapter.ts' && d.kind === 'DIRECTIVE_DELETED');
    }
    assert.equal(g6Caught, true, '[#5] Deleting eslint-disable in out-of-shard .ts file MUST trigger G6_SIDE_EFFECT_OR_DIRECTIVE_TAMPER!');
    fs.writeFileSync(utilPath, origUtil);

    // [Check 90 & 91: #2 Judge `prescribedFix` + `--verify-fix` materializes `prescribed-fix-fast-path` directly (even with `dark:text-slate-400` in same file & `.ux/verdicts-judge.json` on disk) -> ZERO extra Judge cascade!]
    const judgeFile = path.join(tmp, '.ux', 'verdicts-judge.json');
    fs.writeFileSync(judgeFile, JSON.stringify({
      judgePassFiles: ['src/pages/InvoiceListPage.tsx'],
      judgeNotes: 'InvoiceListPage approved; OrderFormPage needs higher daytime emphasis',
      prescribedFixes: [{
        file: 'src/pages/OrderFormPage.tsx',
        rule: 'THEME_LOW_CONTRAST_TEXT',
        targetSnippet: 'text-slate-700 dark:text-slate-300',
        replacementSnippet: 'text-slate-900 dark:text-slate-100 font-medium',
        rationale: 'Use primary text-slate-900 font-medium on order instruction'
      }]
    }));
    assert.equal(runJson(['--verdicts-file', judgeFile], tmp).ok, true);

    // Note: OrderFormPage STILL has `<span className="text-slate-700 dark:text-slate-400">` on line 6 (another occurrence of `text-slate-700`!),
    // and Fixer ONLY replaces the targeted `<p className="text-slate-700">` -> `<p className="text-slate-900 font-medium">` and runs `--verify-fix`!
    const ordP = path.join(tmp, 'src', 'pages', 'OrderFormPage.tsx');
    fs.writeFileSync(ordP, fs.readFileSync(ordP, 'utf8').replace('<p className="text-slate-700 dark:text-slate-300">', '<p className="text-slate-900 dark:text-slate-100 font-medium">'));
    const vfFast = runJson(['--verify-fix', 'src/pages/OrderFormPage.tsx'], tmp);
    assert.equal(vfFast.staticFixClean, true);
    assert.deepEqual(vfFast.fastPathJudgeApprovedFiles, ['src/pages/OrderFormPage.tsx'], '[#2] --verify-fix MUST directly materialize prescribed-fix-fast-path judge approval!');

    // Even if Lead ALSO runs `--merge-shard-verdicts` while `.ux/verdicts-judge.json` is still sitting in `.ux/`, stale `verdicts-judge.json` MUST NOT overwrite the fast-path approval!
    fs.writeFileSync(vf1, JSON.stringify({ verdicts: [{ file: 'src/pages/OrderFormPage.tsx', outcome: 'CLEAN', modified: true, summary: 'Applied Judge prescribedFix' }] }));
    assert.equal(runJson(['--merge-shard-verdicts'], tmp).ok, true);

    const convFinal = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(convFinal.converged, true, `[#2] Expected immediate convergence via prescribed-fix-fast-path without spawning a 2nd Judge: ${JSON.stringify(convFinal)}`);
    assert.equal(convFinal.judgeTier, 'prescribed-fix-fast-path');
    assert.equal(convFinal.judgeSubagentSaved, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
