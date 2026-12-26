import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function runV97CrossProjectSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v97_suite_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'v97@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'V97Test'], { cwd: tmp });

    // Create custom project browser harness agent definition + tsconfig.json (WITHOUT package.json "typecheck" script!)
    fs.mkdirSync(path.join(tmp, '.claude', 'agents'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.claude', 'agents', 'project-browser-tester.md'), '# Custom Project Browser Tester Agent\n');
    fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify({ compilerOptions: { noEmit: true, jsx: 'react-jsx' } }, null, 2));
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v97-cross-project-app',
      type: 'module',
      scripts: { lint: 'node fake-lint.js' },
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' }
    }));
    fs.writeFileSync(path.join(tmp, 'fake-lint.js'), 'console.log("0 errors, 0 warnings");\n');

    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'components'), { recursive: true });

    // File 1: Has BOTH a real defect (text-slate-600 on dark surface) AND an intentional fixed rail (w-80 -> RIGID_WIDE_PANEL FP)
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'EditorSurface.tsx'), `export function EditorSurface() {
  return (
    <div className="bg-slate-900 text-slate-100 flex">
      <aside className="w-80 border-r border-slate-700">Inspector Rail</aside>
      <p className="text-slate-600">Low contrast helper copy</p>
    </div>
  );
}
`);
    // File 2: Clean surface in Mode B
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'DashboardSurface.tsx'), `export function DashboardSurface() {
  const [tab, setTab] = useState('overview');
  return <main className="bg-slate-900 text-slate-100"><button type="button" className="bg-indigo-600 text-white" onClick={() => setTab('overview')}>{tab}</button></main>;
}
`);
    // File 3: Out-of-shard component touched later via --extend-session during regression fix
    fs.writeFileSync(path.join(tmp, 'src', 'components', 'OutOfShardFooter.tsx'), `export function OutOfShardFooter() {
  return <footer className="bg-slate-900 text-slate-300"><span className="text-[11px]">Footer Version Note</span></footer>;
}
`);

    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'init-v97'], { cwd: tmp });

    // [Check 37: #5 + #7] --probe MUST auto-include `tsc --noEmit` in qualityGates even without scripts.typecheck, AND auto-detect customActor!
    const probeRes = runJson(['--probe', tmp], tmp);
    assert.ok(probeRes.profile.qualityGates.some((g) => /\btsc\s+--noEmit\b/.test(g)), `Expected tsc --noEmit in qualityGates, got ${JSON.stringify(probeRes.profile.qualityGates)}`);
    assert.equal(probeRes.profile.browserHarness?.customActor?.name, 'project-browser-tester', 'Expected custom project browser agent detection');

    // Also test --sync-profile backfilling tsc --noEmit when upgrading an older profile that lacked tsc!
    const profPath = probeRes.savedProfilePath;
    const strippedProf = JSON.parse(fs.readFileSync(profPath, 'utf8'));
    strippedProf.qualityGates = ['npm run lint'];
    strippedProf.schemaVersion = 18;
    fs.writeFileSync(profPath, JSON.stringify(strippedProf, null, 2));
    runJson(['--sync-profile'], tmp);
    const syncedProf = JSON.parse(fs.readFileSync(profPath, 'utf8'));
    assert.ok(syncedProf.qualityGates.some((g) => /\btsc\s+--noEmit\b/.test(g)), '--sync-profile must backfill tsc --noEmit');

    // [Check 38: #7 Proportional Browser Topology] Small scope (<=3 files, <=2 routes) MUST NOT recommend heavy 2-3+1 parallel shards!
    const compact1 = runJson(['--compact'], tmp);
    assert.ok(['project-custom-browser-harness', 'single-spot-check-subagent'].includes(compact1.browserVerificationPlan.recommendedTopology));
    assert.ok(compact1.browserVerificationPlan.allowedExecutionActors.includes('project-browser-tester'));

    // [Check 39: #3 + #6] Mode B audit using `{ "verdicts": [...] }` alias -> then `--switch-mode refactor` turns CONFIRMED_DEFECT into Mode A queue!
    const vf = path.join(tmp, '.ux', 'verdicts.json');
    fs.writeFileSync(vf, JSON.stringify({
      verdicts: [
        { file: 'src/pages/EditorSurface.tsx', status: 'CONFIRMED_DEFECT', summary: 'Helper copy text-slate-600 fails 4.5:1 on bg-slate-900' },
        { file: 'src/pages/DashboardSurface.tsx', status: 'PASS', summary: 'Clean dashboard view' },
        { file: 'src/components/OutOfShardFooter.tsx', status: 'FALSE_POSITIVE', rules: ['SUB_12PX_READABLE'], dispositionReason: 'Non-interactive build stamp footer micro-label initially deferred' }
      ]
    }));
    const modeBCommit = runJson(['--verdicts-file', vf], tmp);
    assert.equal(modeBCommit.ok, true, '`{ "verdicts": [...] }` alias must be accepted cleanly');
    assert.equal(runJson(['--verify-convergence', '--mode', 'audit', '--summary'], tmp).converged, true);

    const switched = runJson(['--switch-mode', 'refactor'], tmp);
    assert.equal(switched.ok, true);
    assert.equal(switched.switchedTo, 'refactor');
    assert.equal(switched.confirmedDefectTargetCount, 1, 'Expected EditorSurface.tsx promoted to Mode A target queue');
    assert.equal(switched.confirmedDefectQueue[0].file, 'src/pages/EditorSurface.tsx');
    assert.ok(switched.preservedResolvedCount >= 2, 'Clean Mode B surfaces must stay preserved');

    // [Check 40: #1 Per-Hotspot Dispositions inside status: "PASS"]
    // Fix real defect (text-slate-600 -> text-slate-300 + structural wrapper) in EditorSurface.tsx while keeping w-80, and commit status: "PASS" with hotspotDispositions!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'EditorSurface.tsx'), `export function EditorSurface() {
  return (
    <div className="bg-slate-900 text-slate-100 flex">
      <aside className="w-80 border-r border-slate-700">Inspector Rail</aside>
      <section aria-label="helper"><p className="text-slate-300">Accessible helper copy</p></section>
    </div>
  );
}
`);
    fs.writeFileSync(vf, JSON.stringify({
      verdicts: [{
        file: 'src/pages/EditorSurface.tsx',
        status: 'PASS',
        modified: true,
        rulesFixed: ['THEME_LOW_CONTRAST_TEXT'],
        summary: 'Fixed low-contrast helper copy while scoping w-80 rail FP via hotspotDispositions',
        hotspotDispositions: [
          { rule: 'RIGID_WIDE_PANEL', lines: '4', status: 'FALSE_POSITIVE', reason: 'Desktop split-pane inspector rail intentionally fixed at 320px' }
        ]
      }]
    }));
    const passWithFp = runJson(['--verdicts-file', vf], tmp);
    assert.equal(passWithFp.ok, true, 'status="PASS" + hotspotDispositions must succeed without semantic distortion');
    const ledAfterPass = JSON.parse(fs.readFileSync(path.join(tmp, '.ux', 'audit-ledger.json'), 'utf8'));
    assert.equal(ledAfterPass.entries['src/pages/EditorSurface.tsx'].status, 'PASS', 'Ledger primary status must remain PASS (not overwritten to FALSE_POSITIVE)');
    assert.deepEqual(ledAfterPass.entries['src/pages/EditorSurface.tsx'].rulesResolved, ['THEME_LOW_CONTRAST_TEXT']);

    // [Check 41: #4 --extend-session for out-of-shard regression fix]
    const extRes = runJson(['--extend-session', 'src/components/OutOfShardFooter.tsx', '--reason', 'Raise footer version text to 12px text-xs during regression polish'], tmp);
    assert.equal(extRes.ok, true);
    assert.ok(extRes.extendedFiles.includes('src/components/OutOfShardFooter.tsx'));
    fs.writeFileSync(path.join(tmp, 'src', 'components', 'OutOfShardFooter.tsx'), `export function OutOfShardFooter() {
  return <footer className="bg-slate-900 text-slate-300"><span className="text-xs">Footer Version Note</span></footer>;
}
`);

    // [Check 42 & 43: #2 Judge prescribedFix Fast-Path + Unjudged-Delta Lite Mechanical Judge + #7 Custom Harness browserEvidence!]
    // First Judge signs off OutOfShardFooter.tsx OR rejects EditorSurface.tsx with prescribedFix (`text-slate-300` -> `text-slate-200`)!
    fs.writeFileSync(vf, JSON.stringify({
      judgePassFiles: ['src/components/OutOfShardFooter.tsx'],
      judgeNotes: 'Footer 12px upgrade clean',
      prescribedFixes: [{
        file: 'src/pages/EditorSurface.tsx',
        targetSnippet: 'text-slate-300',
        replacementSnippet: 'text-slate-200',
        rationale: 'Match primary editor pane token text-slate-200'
      }]
    }));
    assert.equal(runJson(['--verdicts-file', vf], tmp).ok, true);

    // Fixer applies Judge's prescribedFix verbatim (`text-slate-200`) + submits custom harness browserEvidence -> MUST fast-pass G4 with ZERO second Final Judge!
    const updatedEditor = fs.readFileSync(path.join(tmp, 'src', 'pages', 'EditorSurface.tsx'), 'utf8').replace('text-slate-300', 'text-slate-200');
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'EditorSurface.tsx'), updatedEditor);
    assert.equal(runJson(['--verify-fix', 'src/pages/EditorSurface.tsx,src/components/OutOfShardFooter.tsx'], tmp).staticFixClean, true);

    fs.writeFileSync(vf, JSON.stringify({
      browserEvidence: { actor: 'project-browser-tester', routesTested: ['/editor'], passed: true, summary: 'Spot-checked /editor contrast and layout' },
      verdicts: [{
        file: 'src/pages/EditorSurface.tsx',
        status: 'PASS',
        modified: true,
        summary: 'Applied Judge prescribedFix text-slate-200 verbatim'
      }]
    }));
    assert.equal(runJson(['--verdicts-file', vf], tmp).ok, true);

    // [Check 44] Verify convergence passes EXIT=0 with judgeTier === 'prescribed-fix-fast-path' AND verificationTier === 'STATIC_SEMANTIC_AND_LIVE_BROWSER'!
    const finalConv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(finalConv.converged, true, `Expected prescribed-fix-fast-path convergence without second Judge, got ${JSON.stringify(finalConv)}`);
    assert.equal(finalConv.judgeTier, 'prescribed-fix-fast-path');
    assert.equal(finalConv.judgeSubagentSaved, true);
    assert.equal(finalConv.verificationTier, 'STATIC_SEMANTIC_AND_LIVE_BROWSER');
    assert.equal(finalConv.dispositionBreakdown.passWithScopedDispositions >= 1, true);

    // [Check 45: #2B Unjudged-Delta Lite Mechanical Judge]
    // Even though EditorSurface.tsx had a structural JSX diff earlier (and is ALREADY judged!),
    // a new purely mechanical 1-line token edit on DashboardSurface.tsx MUST auto-pass G4 via lite-mechanical-auto (0 extra Judge)!
    const dashUpdated = fs.readFileSync(path.join(tmp, 'src', 'pages', 'DashboardSurface.tsx'), 'utf8').replace('bg-indigo-600', 'bg-indigo-700');
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'DashboardSurface.tsx'), dashUpdated);
    fs.writeFileSync(vf, JSON.stringify({
      verdicts: [{ file: 'src/pages/DashboardSurface.tsx', status: 'PASS', modified: true, rulesFixed: ['SURFACE_CAMOUFLAGE_CONTROL'], summary: 'Mechanical button token tweak' }]
    }));
    assert.equal(runJson(['--verdicts-file', vf], tmp).ok, true);
    const wave2Conv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(wave2Conv.converged, true, 'Unjudged mechanical neighbor fix must auto-pass without re-judging structural Wave-1 files');
    assert.equal(wave2Conv.judgeTier, 'lite-mechanical-auto');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
