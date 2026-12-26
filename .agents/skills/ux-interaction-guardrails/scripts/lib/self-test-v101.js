/**
 * UX Interaction Guardrails v10.1 self-test suite (Checks 76-83): All 7 v10.0 field feedback items end-to-end.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function runV101FieldFeedbackSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v101_suite_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'v101@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'V101Test'], { cwd: tmp });

    fs.mkdirSync(path.join(tmp, 'src', 'locales'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });

    // Slow gate script for [#2] adaptive & configurable gate timeout check
    fs.writeFileSync(path.join(tmp, 'slow-gate.js'), `
const ms = Number(process.env.SLOW_MS || 0);
const end = Date.now() + ms;
while (Date.now() < end) {}
console.log('0 errors, 0 warnings');
`);
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v101-app',
      scripts: { lint: 'node slow-gate.js' },
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', antd: '^5.22.0' }
    }));

    // [#6] Bilingual TypeScript locale files with CJK keys ("開始", '儲存變更', unquoted `系統`), colons & ASCII words inside values!
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'en.ts'), `export const en: Record<string, any> = {
  "開始": "Start: confirm {count} items",
  '儲存變更': 'Save: Ctrl+S',
  系統: {
    "僅英文鍵": "OnlyInEnValue"
  }
} as const;\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'zh.ts'), `// Comment mentioning 僅英文鍵 and OnlyInEnValue must NEVER fool AST!
export const zh: Record<string, any> = {
  "開始": "開始執行: 請確認 {count} 項 (OnlyInEnValue)",
  '儲存變更': '儲存變更: Ctrl+S',
  系統: {}
} as const;\n`);

    // 4 pages so shards split & Mode B -> Mode A switch prunes clean pages
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'AlphaFormPage.tsx'), `import { useState } from 'react';
export function AlphaFormPage() {
  const [v, setV] = useState('');
  return <main className="bg-white p-4"><p className="text-slate-300">Faint alpha</p><button onClick={() => setV('x')} className="bg-indigo-600 text-white px-3 py-1">Go</button>{v}</main>;
}\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'BetaTablePage.tsx'), `import { useState } from 'react';
export function BetaTablePage() {
  const [v, setV] = useState('');
  return <main className="bg-white p-4"><p className="text-slate-300">Faint beta</p><button onClick={() => setV('y')} className="bg-indigo-600 text-white px-3 py-1">Go</button>{v}</main>;
}\n`);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'GammaCleanPage.tsx'), `import { useState } from 'react';
export function GammaCleanPage() {
  const [n, setN] = useState(0);
  return <main className="bg-white text-slate-900 p-4"><button onClick={() => setN(n + 1)} className="bg-indigo-600 text-white px-3 py-1">Count {n}</button></main>;
}\n`);

    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'init-v101'], { cwd: tmp });

    // [Check 76 & 77: #1 Fail-Loud on 0/skipped quality gates + #2 Adaptive & configurable gate timeout]
    const probe = runJson(['--probe', tmp], tmp);
    assert.ok(probe.profile.qualityGateTimeoutMs >= 45000, `Expected adaptive qualityGateTimeoutMs >= 45000ms, got ${probe.profile.qualityGateTimeoutMs}`);

    const cfgP = path.join(tmp, '.ux', 'env-profile.json');
    const savedProf = JSON.parse(fs.readFileSync(cfgP, 'utf8'));
    savedProf.qualityGates = ['npx --no-install tsc --noEmit'];
    fs.writeFileSync(cfgP, JSON.stringify(savedProf, null, 2));

    let skippedFailedLoud = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--run-gates'], { cwd: tmp, stdio: 'pipe' });
    } catch (e) {
      const gRes = JSON.parse(e.stdout.toString());
      skippedFailedLoud = gRes.ok === false && gRes.executedGateCount === 0 && /FAIL_LOUD/.test(gRes.errorCode || '');
    }
    assert.equal(skippedFailedLoud, true, '[#1] --run-gates MUST fail-loud (exit 2) when 0 gates execute instead of returning ok:true!');
    assert.equal(runJson(['--run-gates', '--allow-skipped-gates'], tmp).ok, true, '--allow-skipped-gates explicit opt-in must pass');

    // Restore real gate & test [#2] timeout detection (`--gate-timeout-ms 80` with 260ms slow gate -> QUALITY_GATE_TIMEOUT; 5000ms -> PASS)
    savedProf.qualityGates = ['npm run lint'];
    fs.writeFileSync(cfgP, JSON.stringify(savedProf, null, 2));
    let timedOutCaught = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--run-gates', '--gate-timeout-ms', '80'], {
        cwd: tmp, env: { ...process.env, SLOW_MS: '260' }, stdio: 'pipe'
      });
    } catch (e) {
      const tRes = JSON.parse(e.stdout.toString());
      timedOutCaught = tRes.ok === false && tRes.errorCode === 'QUALITY_GATE_TIMEOUT' && tRes.timedOutGateCount === 1;
    }
    assert.equal(timedOutCaught, true, '[#2] --run-gates MUST detect ETIMEDOUT and report QUALITY_GATE_TIMEOUT!');
    const fastGateOk = runJson(['--run-gates', '--gate-timeout-ms', '15000'], tmp);
    assert.equal(fastGateOk.ok, true);
    assert.equal(fastGateOk.timeoutMsUsed, 15000);

    // [Check 78: #3 Pinned `.ux/shard-plan.json` Single-Source-of-Truth parity across `--switch-mode`, `--shard-context`, and `--compact`!]
    runJson(['--start-session'], tmp);
    fs.writeFileSync(path.join(tmp, '.ux', 'shard-verdicts-audit.json'), JSON.stringify({
      verdicts: [
        { file: 'src/pages/AlphaFormPage.tsx', outcome: 'CONFIRMED_DEFECT', summary: 'Alpha text-slate-300 fails daytime contrast', hotspots: [{ rule: 'THEME_LOW_CONTRAST_TEXT', disposition: 'CONFIRMED_DEFECT', reason: '1.49:1 contrast on white' }] },
        { file: 'src/pages/BetaTablePage.tsx', outcome: 'CONFIRMED_DEFECT', summary: 'Beta text-slate-300 fails daytime contrast', hotspots: [{ rule: 'THEME_LOW_CONTRAST_TEXT', disposition: 'CONFIRMED_DEFECT', reason: '1.49:1 contrast on white' }] },
        { file: 'src/pages/GammaCleanPage.tsx', outcome: 'CLEAN', summary: 'Gamma page passes R1-R6' }
      ]
    }));
    assert.equal(runJson(['--verdicts-file', '.ux/shard-verdicts-audit.json'], tmp).ok, true);
    fs.rmSync(path.join(tmp, '.ux', 'shard-verdicts-audit.json'), { force: true });

    const sw = runJson(['--switch-mode', 'refactor', '--shard-size', '1'], tmp);
    assert.ok(sw.planId, 'Expected deterministic planId on --switch-mode');
    // Fix AlphaFormPage BEFORE calling --shard-context (0 static hotspots left!) to verify pinned file NEVER disappears from --shard-context!
    const alphaP = path.join(tmp, 'src', 'pages', 'AlphaFormPage.tsx');
    fs.writeFileSync(alphaP, fs.readFileSync(alphaP, 'utf8').replace('text-slate-300', 'text-slate-800'));

    const sctx = runJson(['--shard-context', sw.shards[0].shardId], tmp);
    assert.equal(sctx.planSource, 'pinned-shard-plan', '[#3] CLI --shard-context MUST read pinned-shard-plan (never tripped by default targetPath)!');
    assert.equal(sctx.planId, sw.planId);
    assert.deepEqual(sctx.exclusiveWriteFiles, sw.shards[0].files, '[#3] --shard-context exclusiveWriteFiles must 100% match pinned mutex list');
    assert.deepEqual(sctx.files.map((f) => f.file), sw.shards[0].files, '[#3] --shard-context files[] must 100% match pinned mutex list even after hotspot edits');

    const compactAfterSwitch = runJson(['--compact'], tmp);
    assert.equal(compactAfterSwitch.pinnedShardPlan?.planId, sw.planId, '[#3] --compact must reflect active pinned shard planId');
    assert.deepEqual(compactAfterSwitch.shards[0].files, sw.shards[0].files);

    let ghostAborted = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--shard-context', 'shard-99'], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) { ghostAborted = JSON.parse(e.stdout.toString()).errorCode === 'SHARD_NOT_FOUND_ABORT'; }
    assert.equal(ghostAborted, true, 'Non-existent shard in active pinned plan must immediately SHARD_NOT_FOUND_ABORT');

    // [Check 79: #4 Shift-left `--write-verdict` / `--validate-verdicts` + `file`/`targetFile`/`ruleId` alias normalization]
    const badPath = path.join(tmp, '.ux', 'shard-verdicts-malformed.json');
    let badRejected = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--write-verdict', badPath, JSON.stringify({
        verdicts: [{ file: 'src/pages/AlphaFormPage.tsx', outcome: 'CLEAN', hotspots: ['THEME_LOW_CONTRAST_TEXT'] }]
      })], { cwd: tmp, stdio: 'pipe' });
    } catch (e) {
      badRejected = JSON.parse(e.stdout.toString()).valid === false && !fs.existsSync(badPath);
    }
    assert.equal(badRejected, true, '[#4] --write-verdict MUST reject string hotspot array items BEFORE writing file to disk!');

    const aliasOut = path.join(tmp, '.ux', 'shard-verdicts-shard-1.json');
    const writeOk = runJson(['--write-verdict', aliasOut, JSON.stringify({
      verdicts: [{
        targetFile: 'src/pages/AlphaFormPage.tsx',
        outcome: 'CLEAN',
        modified: true,
        summary: 'Fixed alpha contrast and added behavioral state guard',
        hotspots: [{ ruleId: 'RIGID_WIDE_PANEL', disposition: 'NOT_A_DEFECT', reason: 'No rigid wide panel in AlphaFormPage' }]
      }],
      sharedWriteProposals: [{ file: 'src/locales/en.ts', entries: { '對話框.確認': 'Confirm', '對話框.取消': 'Cancel' } }]
    })], tmp);
    assert.equal(writeOk.valid, true, '[#4] --write-verdict must normalize targetFile/file/ruleId aliases and pass');
    assert.ok(writeOk.normalizedAliases.length >= 3);

    // [Check 80, 81 & 82: #6 CJK AST locale parser + #5 Official `--merge-shared-writes` dedupe, conflict & asymmetry checks]
    // Right now zh.ts is missing `系統.僅英文鍵` AND `對話框.確認`/`對話框.取消` -> `--merge-shared-writes` MUST fail-loud with CJK missingKeys!
    let asymCaught = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--merge-shared-writes'], { cwd: tmp, stdio: 'pipe' });
    } catch (e) {
      const mErr = JSON.parse(e.stdout.toString());
      const zhMiss = mErr.localeSymmetry?.asymmetricFiles?.find((x) => x.localeFile.endsWith('zh.ts'))?.missingKeys || [];
      asymCaught = mErr.errorCode === 'LOCALE_KEY_ASYMMETRY_DETECTED' && zhMiss.includes('系統.僅英文鍵') && zhMiss.includes('對話框.確認');
    }
    assert.equal(asymCaught, true, '[#5 & #6] --merge-shared-writes + CJK AST parser MUST catch missing CJK keys ("系統.僅英文鍵", "對話框.確認") ignoring comments/values!');

    // Add conflicting proposal first -> MUST fail with SHARED_WRITE_KEY_CONFLICT without creating TS1117 duplicate keys!
    fs.writeFileSync(path.join(tmp, '.ux', 'shared-writes-conflict.json'), JSON.stringify([
      { targetFile: 'src/locales/en.ts', entries: { '對話框.確認': 'DIFFERENT_CONFLICTING_TEXT' } }
    ]));
    let conflictCaught = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--merge-shared-writes'], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) { conflictCaught = JSON.parse(e.stdout.toString()).errorCode === 'SHARED_WRITE_KEY_CONFLICT'; }
    assert.equal(conflictCaught, true, '[#5] Conflicting sharedWriteProposals across shards must fail-loud with SHARED_WRITE_KEY_CONFLICT');

    // Replace conflict with symmetric CJK + duplicate-deduped proposals across en.ts & zh.ts -> `--merge-shared-writes` succeeds cleanly!
    fs.rmSync(path.join(tmp, '.ux', 'shared-writes-conflict.json'), { force: true });
    const betaP = path.join(tmp, 'src', 'pages', 'BetaTablePage.tsx');
    fs.writeFileSync(betaP, `import { useState, useEffect } from 'react';
export function BetaTablePage() {
  const [v, setV] = useState('');
  useEffect(() => { document.title = v || 'Beta'; }, [v]);
  return <main className="bg-white p-4"><p className="text-slate-800">Crisp beta</p><button onClick={() => setV('y')} className="bg-indigo-600 text-white px-3 py-1">Go</button>{v}</main>;
}\n`);
    runJson(['--write-verdict', path.join(tmp, '.ux', 'shard-verdicts-shard-2.json'), JSON.stringify({
      verdicts: [{ file: 'src/pages/BetaTablePage.tsx', outcome: 'CLEAN', modified: true, summary: 'Fixed beta contrast and document title sync', hotspots: [] }],
      sharedWriteProposals: [
        { targetFile: 'src/locales/en.ts', entries: { '對話框.確認': 'Confirm' } },
        { targetFile: 'src/locales/zh.ts', entries: { '系統.僅英文鍵': '補齊中文鍵', '對話框.確認': '確認', '對話框.取消': '取消' } }
      ]
    })], tmp);

    const mergeSw = runJson(['--merge-shared-writes'], tmp);
    assert.equal(mergeSw.ok, true, `Expected --merge-shared-writes to succeed symmetrically, got ${JSON.stringify(mergeSw)}`);
    assert.equal(mergeSw.localeSymmetry.symmetric, true);
    assert.ok(mergeSw.sharedWriteReport.deduplicatedKeyCount >= 1);
    const zhMergedTxt = fs.readFileSync(path.join(tmp, 'src', 'locales', 'zh.ts'), 'utf8');
    assert.equal((zhMergedTxt.match(/對話框/g) || []).length, 1, '[#5] Nested CJK namespace "對話框" must be emitted ONCE (zero TS1117 duplicate keys)!');

    // [Check 83: #7 Strict Fixer & Final Judge Output Contract + Pre-Return `--validate-verdicts` catching malformed Judge JSON]
    assert.ok(sw.fixerDispatches[0].readySubagentPrompt.includes('--validate-verdicts'), '[#7] Fixer prompt must require --validate-verdicts self-check');
    assert.equal(runJson(['--merge-shard-verdicts'], tmp).ok, true);

    let judgePromptVerified = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--verify-convergence', '--mode', 'refactor', '--summary'], { cwd: tmp, stdio: 'pipe' });
    } catch (e) {
      const cRep = JSON.parse(e.stdout.toString());
      judgePromptVerified = Boolean(cRep.judgeDispatchPrompt?.readyJudgePrompt?.includes('--validate-verdicts') && cRep.judgeDispatchPrompt?.readyJudgePrompt?.includes('judgePassFiles'));
    }
    assert.equal(judgePromptVerified, true, '[#7] G4 blocker must emit judgeDispatchPrompt with minimal copy-valid example + --validate-verdicts!');

    // Prove malformed Judge verdicts.json (e.g. typo `passedFiles` or object inside `judgePassFiles`) is caught immediately by --validate-verdicts!
    const badJudgeP = path.join(tmp, '.ux', 'verdicts-judge-bad.json');
    fs.writeFileSync(badJudgeP, JSON.stringify({ passedFiles: ['src/pages/AlphaFormPage.tsx'], judgeNotes: 'Looks good' }));
    let badJudgeCaught = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--validate-verdicts', badJudgeP], { cwd: tmp, stdio: 'pipe' }); }
    catch (e) { badJudgeCaught = JSON.parse(e.stdout.toString()).valid === false; }
    assert.equal(badJudgeCaught, true, '[#7] Malformed Final Judge verdicts.json must fail --validate-verdicts before Lead commit!');
    fs.rmSync(badJudgeP, { force: true });

    const goodJudgeP = path.join(tmp, '.ux', 'verdicts-judge.json');
    runJson(['--write-verdict', goodJudgeP, JSON.stringify({
      judgePassFiles: ['src/pages/AlphaFormPage.tsx', 'src/pages/BetaTablePage.tsx'],
      judgeNotes: 'Verified R1-R6 invariants, daytime contrast, and CJK locale symmetry'
    })], tmp);
    assert.equal(runJson(['--verdicts-file', goodJudgeP], tmp).ok, true);
    const finalConv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(finalConv.converged, true, `Expected full v10.1 convergence, got ${JSON.stringify(finalConv)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
