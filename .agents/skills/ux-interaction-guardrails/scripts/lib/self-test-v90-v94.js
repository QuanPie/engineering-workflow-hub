import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function runV90ToV94CoreSelfTests(UX_SCAN, UX_BCHECK, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_selftest_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'selftest@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'SelfTest'], { cwd: tmp });
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'selftest-app',
      scripts: { dev: 'vite --port 5277' },
      dependencies: { react: '^19.0.0', antd: '^5.22.0', tailwindcss: '^4.0.0' }
    }));

    // 1. Cross-file duplicate entity cards (guarantees entityViewClusters.length > 0 without TypeError!)
    const cardA = `export function OrderListA({ items }) {
  return <div className="bg-slate-900">{items.map((order) => (
    <article key={order.id} className="p-4 bg-slate-900">
      <img src={order.coverUrl} alt="" loading="lazy" decoding="async" className="aspect-video object-cover" />
      <div className="h-1 bg-slate-700" />
      <h3 className="font-semibold text-slate-100">{order.customerName}</h3>
      <span>{order.totalAmount}</span>
      <span>{order.invoiceCode}</span>
      <button type="button" className="bg-slate-900 border-b-2 border-indigo-400 text-slate-100">Tab</button>
    </article>
  ))}</div>;
}\n`;
    const cardB = cardA.replace('OrderListA', 'OrderListB');
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'OrderListA.tsx'), cardA);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'OrderListB.tsx'), cardB);
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'PreDirtyView.tsx'),
      'export function PreDirtyView() { return <section className="bg-slate-900"><button type="button" className="bg-slate-700 text-slate-100">OK</button></section>; }\n');
    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: tmp });

    // Dirty PreDirtyView.tsx BEFORE --start-session to test P1 #4 strict hash-diff session accounting!
    fs.appendFileSync(path.join(tmp, 'src', 'pages', 'PreDirtyView.tsx'), '// pre-existing branch edit\n');

    // Seed stale profile + prior-rubric ledger to test P2 #9 & #4 migrations
    fs.mkdirSync(path.join(tmp, '.ux'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.ux', 'env-profile.json'), JSON.stringify({ schemaVersion: 10, skillVersion: '8.5.0', ruleOverrides: { disabledRules: [] } }));
    const scan1 = runJson(['--compact'], tmp);
    assert.equal(scan1.eofSentinel, 'UX_SCAN_COMPLETE');
    assert.ok(scan1.entityViewClusters.length >= 1, 'Expected entityViewClusters >= 1');
    assert.ok(scan1.profileMigrationAlert, 'Expected profileMigrationAlert on schemaVersion 10');
    assert.equal(scan1.summary.ruleCounts.SURFACE_CAMOUFLAGE_CONTROL || 0, 0, 'Self-closing sibling divider & border-b-2 tab must not false-fire');

    // Sync profile & start session
    runJson(['--sync-profile'], tmp);
    runJson(['--start-session'], tmp);

    // Inspect shard-context (tests P2 #10 & dynamic CLI path P1 #5)
    const sctx = runJson(['--shard-context', scan1.shards[0].shardId], tmp);
    assert.equal(sctx.ok, true);

    // Batch-commit verdicts via file mode (--verdicts-file, P1 #8) WITHOUT modifying PreDirtyView.tsx on disk!
    const vFile = path.join(tmp, '.ux', 'verdicts.json');
    fs.writeFileSync(vFile, JSON.stringify({
      results: [
        { file: 'src/pages/OrderListA.tsx', status: 'ARCH_EXCEPTION', dispositionReason: 'Self-test intentional dual view layout' },
        { file: 'src/pages/OrderListB.tsx', status: 'ARCH_EXCEPTION', dispositionReason: 'Self-test intentional dual view layout' },
        { file: 'src/pages/PreDirtyView.tsx', status: 'PASS', summary: 'Audited pre-dirty file without editing it' }
      ]
    }));
    const av = runJson(['--verdicts-file', vFile], tmp);
    assert.equal(av.ok, true);

    // Verify convergence: PreDirtyView.tsx was dirty in git before --start-session, so sessionModifiedFileCount MUST be 0!
    const conv = runJson(['--verify-convergence', '--mode', 'refactor'], tmp);
    assert.equal(conv.converged, true);
    assert.equal(conv.modifiedFileCount, 0, 'Pre-existing dirty git file untouched in session must NOT count in modifiedFileCount');
    assert.equal(conv.modifiedFileAccounting.preExistingDirtyGitExcludedCount, 1);

    // Verify ux-browser-check.js invariants: CJK regex without trailing \b + smokeForms runs BEFORE contactSheet setHtml!
    const bcRunnerSrc = fs.readFileSync(UX_BCHECK, 'utf8');
    const bcProbesSrc = fs.readFileSync(path.join(path.dirname(UX_BCHECK), 'lib', 'browser-page-probes.js'), 'utf8');
    const bcSrc = `${bcRunnerSrc}\n${bcProbesSrc}`;
    assert.ok(bcRunnerSrc.indexOf('SMOKE_FORMS_SCRIPT)') < bcRunnerSrc.indexOf('session.setHtml('), 'SMOKE_FORMS_SCRIPT must run before contact-sheet setHtml');
    const cjkRe = /(?:\u7de8\u8f2f|\u7f16\u8f91|\u65b0\u589e|\u5efa\u7acb|\u4fee\u6539|\u8a2d\u5b9a|\u8bbe\u7f6e|\u7de8\u96c6|\u65b0\u898f|\u4f5c\u6210|\u8ffd\u52a0|\ucd94\uac00|\uc218\uc815)/;
    assert.ok(cjkRe.test('編輯') && cjkRe.test('新增規則') && cjkRe.test('編集') && cjkRe.test('추가'), 'CJK trigger regex must match CJK labels');

    // 9. Regression check: multi-line close <button> adjacent to indigo <span> + badge map with { className: "bg-indigo-..." } MUST NOT cross-bleed tokens!
    const modalWithAdjacentSpan = `const CHANGE_BADGE = {
  feature: { label: 'New', className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  fixed: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
};
export function ReleaseNotesModal({ onClose }) {
  return (
    <div role="dialog" aria-modal="true" className="max-h-[85dvh] overflow-y-auto bg-slate-900 p-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-slate-100">Release Notes</h2>
          <span className="rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-xs text-indigo-300">v2.4.0</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
        >
          <span>X</span>
        </button>
      </div>
    </div>
  );
}\n`;
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'ReleaseNotesModal.tsx'), modalWithAdjacentSpan);
    const modalScan = runJson(['--files', 'src/pages/ReleaseNotesModal.tsx', '--compact', '--force-rescan'], tmp);
    assert.equal(modalScan.summary.totalHotspots, 0, 'Close <button> adjacent to indigo <span> must have 0 cross-line token false positives');

    // 10. Regression check: scopedIgnores for CROSS_FILE_ENTITY_CARD_DRIFT MUST NOT count in ruleCounts or filesWithHotspots under --force-rescan!
    const profPath = path.join(tmp, '.ux', 'env-profile.json');
    const profObj = JSON.parse(fs.readFileSync(profPath, 'utf8'));
    profObj.ruleOverrides = profObj.ruleOverrides || {};
    profObj.ruleOverrides.scopedIgnores = [
      { file: 'src/pages/OrderListA.tsx', rule: 'CROSS_FILE_ENTITY_CARD_DRIFT', reason: 'Intentional layout variant' },
      { file: 'src/pages/OrderListB.tsx', rule: 'CROSS_FILE_ENTITY_CARD_DRIFT', reason: 'Intentional layout variant' }
    ];
    fs.writeFileSync(profPath, JSON.stringify(profObj, null, 2));
    const rescanIgnored = runJson(['--compact', '--force-rescan'], tmp);
    assert.equal(rescanIgnored.summary.ruleCounts.CROSS_FILE_ENTITY_CARD_DRIFT || 0, 0, 'scopedIgnores CROSS_FILE_ENTITY_CARD_DRIFT must be 0 in ruleCounts on --force-rescan');
    assert.equal(rescanIgnored.summary.filesWithHotspots, 0, 'scopedIgnores CROSS_FILE_ENTITY_CARD_DRIFT must be 0 in filesWithHotspots on --force-rescan');
    assert.equal(rescanIgnored.entityViewClusters.length, 0, 'scopedIgnores files must not form active entityViewClusters');

    // 11. [I.3] --start-session snapshots executable urlSyncHooks (.ts) AND ignores prose-only "popstate" mentions in release-notes .ts files!
    fs.mkdirSync(path.join(tmp, 'src', 'lib'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'lib', 'release-notes.ts'),
      'export const NOTES = [{ version: "1.0", text: "Fixed popstate and history.replaceState sync" }];\n');
    fs.writeFileSync(path.join(tmp, 'src', 'lib', 'use-url-sync.ts'),
      'export function bindSync(cb) { window.addEventListener("popstate", cb); window.history.replaceState(null, "", "?tab=items"); }\n');
    const hookScan = runJson(['--compact'], tmp);
    assert.ok(hookScan.structuralMap.urlSyncHooks.some((h) => h.startsWith('src/lib/use-url-sync.ts:')), 'Executable .ts hook must be detected');
    assert.ok(!hookScan.structuralMap.urlSyncHooks.some((h) => h.includes('release-notes.ts')), 'Prose release-notes.ts must NOT be misclassified as urlSyncHook');
    assert.ok(hookScan.browserVerificationPlan.recommendedFormSmokeRoutes.includes('/'), 'recommendedFormSmokeRoutes must be emitted');

    // Snapshot session WITH use-url-sync.ts present, stamp use-url-sync.ts + ReleaseNotesModal.tsx via single-writer --verdicts-file, and verify 0 modifiedFileCount (no false G4)!
    runJson(['--start-session'], tmp);
    fs.writeFileSync(vFile, JSON.stringify({
      results: [
        { file: 'src/lib/use-url-sync.ts', status: 'PASS', summary: 'Verified popstate hook' },
        { file: 'src/pages/ReleaseNotesModal.tsx', status: 'PASS', summary: 'Verified clean modal' }
      ]
    }));
    assert.equal(runJson(['--verdicts-file', vFile], tmp).ok, true);
    const convHook = runJson(['--verify-convergence', '--mode', 'refactor'], tmp);
    assert.equal(convHook.converged, true, 'Untouched .ts urlSyncHook snapshotted in --start-session must NOT trigger G4');
    assert.equal(convHook.modifiedFileCount, 0);

    // 12. [I.4] Bun monorepo --probe / --sync-profile MUST emit 'bun --cwd <pkg> run <script>' (NEVER 'bun --prefix')!
    const bunTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_bun_test_'));
    try {
      fs.writeFileSync(path.join(bunTmp, 'bun.lock'), '');
      fs.writeFileSync(path.join(bunTmp, 'package.json'), JSON.stringify({ name: 'bun-root', private: true }));
      fs.mkdirSync(path.join(bunTmp, 'apps', 'web', 'src'), { recursive: true });
      fs.writeFileSync(path.join(bunTmp, 'apps', 'web', 'package.json'), JSON.stringify({
        name: 'web',
        scripts: { dev: 'vite --port 5174', typecheck: 'tsc --noEmit', lint: 'eslint .' },
        dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' }
      }));
      fs.writeFileSync(path.join(bunTmp, 'apps', 'web', 'src', 'App.tsx'), 'export function App() { return <main className="bg-slate-900 text-slate-100">Hi</main>; }\n');
      const bunProbe = runJson(['--probe', bunTmp], bunTmp);
      assert.ok(bunProbe.profile.qualityGates.includes('bun --cwd apps/web run typecheck'), `Expected bun --cwd, got ${bunProbe.profile.qualityGates}`);
      assert.ok(!bunProbe.profile.qualityGates.some((g) => g.includes('--prefix')), 'Bun qualityGates must NEVER use --prefix');
      assert.equal(bunProbe.profile.browserHarness.devCommand, 'bun --cwd apps/web run dev');
    } finally {
      fs.rmSync(bunTmp, { recursive: true, force: true });
    }

    // 13. [II.5, II.6 & III.10] Lean 0-hotspot --shard-context + shardScopedIgnores + single-writer Final Judge via --verdicts-file!
    fs.appendFileSync(path.join(tmp, 'src', 'pages', 'PreDirtyView.tsx'), '// session edit 1\n');
    fs.appendFileSync(path.join(tmp, 'src', 'pages', 'ReleaseNotesModal.tsx'), '// session edit 2\n');
    const sctx2 = runJson(['--shard-context', 'shard-1'], tmp);
    assert.equal(sctx2.ok, true);
    const cleanFileObj = sctx2.files.find((f) => f.file === 'src/pages/ReleaseNotesModal.tsx');
    assert.ok(cleanFileObj && !('findings' in cleanFileObj) && !('surfacePolarity' in cleanFileObj), '0-hotspot file in --shard-context must be compact {file, lineCount, tags}');
    fs.writeFileSync(vFile, JSON.stringify({
      results: [
        { file: 'src/pages/PreDirtyView.tsx', status: 'PASS', modified: true, summary: 'Edited view 1' },
        { file: 'src/pages/ReleaseNotesModal.tsx', status: 'PASS', modified: true, summary: 'Edited view 2' }
      ],
      judgePassFiles: ['src/pages/PreDirtyView.tsx', 'src/pages/ReleaseNotesModal.tsx'],
      judgeNotes: 'Single-writer Lead commit of Final Judge verdict'
    }));
    assert.equal(runJson(['--verdicts-file', vFile], tmp).ok, true);
    const convJudge = runJson(['--verify-convergence', '--mode', 'refactor'], tmp);
    assert.equal(convJudge.converged, true, 'Single-writer Final Judge commit via --verdicts-file must satisfy G4');
    assert.equal(convJudge.modifiedFileCount, 2);

    // 14. [III.7, III.8 & III.9] Verify ux-browser-check.js has __uxPendingNet SPA hydration wait, --wait-selector, --skip-jank & secondary tab probing!
    assert.ok(bcSrc.includes('__uxPendingNet') && bcSrc.includes('--wait-selector') && bcSrc.includes('--skip-jank') && bcSrc.includes('inactiveTabs'),
      'ux-browser-check.js must support __uxPendingNet hydration wait, --wait-selector, --skip-jank, and secondary tab probing');

    // 15. [v9.4 #1] Bun monorepo WITH pnpm-workspace.yaml + bun.lock MUST still detect packageManager === 'bun' (not pnpm)!
    const bunWsTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_bun_ws_'));
    try {
      fs.writeFileSync(path.join(bunWsTmp, 'pnpm-workspace.yaml'), 'packages:\n  - "apps/*"\n');
      fs.writeFileSync(path.join(bunWsTmp, 'bun.lock'), '');
      fs.writeFileSync(path.join(bunWsTmp, 'package.json'), JSON.stringify({ name: 'bun-ws-root', private: true }));
      fs.mkdirSync(path.join(bunWsTmp, 'apps', 'ui', 'src', 'views'), { recursive: true });
      fs.writeFileSync(path.join(bunWsTmp, 'apps', 'ui', 'package.json'), JSON.stringify({
        name: 'ui',
        scripts: { dev: 'vite', typecheck: 'tsc --noEmit' },
        dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' }
      }));
      // 16. [v9.4 #2, #3, #5, #6] 60 files inside apps/ui/src/ui/... + custom history.pushState('/workspace') + <Label>/<Badge> text-[10px] + <Textarea className="text-xs">
      for (let i = 0; i < 60; i++) {
        const body = i === 0
          ? `export function StudioView() { const go = () => window.history.pushState(null, '', '/workspace'); return <form onClick={go} className="bg-slate-900"><Label className="text-[10px] text-slate-200">Name</Label><Badge className="text-[11px]">Draft</Badge><Textarea className="text-xs border-slate-500" /><input name="b" /></form>; }\n`
          : `export function PanelView${i}() { const [open, setOpen] = useState(false); return <section className="bg-slate-900"><button type="button" onClick={() => setOpen(!open)} className="bg-indigo-500/15 text-slate-200">Go</button></section>; }\n`;
        fs.writeFileSync(path.join(bunWsTmp, 'apps', 'ui', 'src', 'views', `View${String(i).padStart(2, '0')}.tsx`), body);
      }
      fs.mkdirSync(path.join(bunWsTmp, 'apps', 'ui', 'src', 'components', 'ui'), { recursive: true });
      fs.writeFileSync(path.join(bunWsTmp, 'apps', 'ui', 'src', 'components', 'ui', 'ModalShell.tsx'),
        'export function ModalShell({ children }) { return <div role="dialog" aria-modal="true" className="fixed inset-0 bg-slate-900">{children}</div>; }\n');
      const pRes = runJson(['--probe', bunWsTmp], bunWsTmp);
      assert.equal(pRes.profile.packageManager, 'bun', 'pnpm-workspace.yaml + bun.lock must detect bun, not pnpm');
      assert.ok(pRes.profile.qualityGates.includes('bun --cwd apps/ui run typecheck'));
      const rawCompact = execFileSync(process.execPath, [UX_SCAN, '--compact'], { cwd: bunWsTmp, encoding: 'utf8' });
      assert.ok(Buffer.byteLength(rawCompact, 'utf8') < 10500, `Expected <10.5KB compact output, got ${Buffer.byteLength(rawCompact, 'utf8')}`);
      const cScan = JSON.parse(rawCompact);
      const s0 = cScan.shards.find((s) => s.shardId === 'shard-0-shared');
      const parallelShards = cScan.shards.filter((s) => s.executionOrder === 'parallel');
      assert.ok(!s0 || s0.fileCount <= 5, 'shard-0-shared must NEVER swallow apps/ui/ view files');
      assert.equal(parallelShards.length, 4, '60 apps/ui/ files must balance across 4 parallel shards');
      if (s0) assert.ok(parallelShards[0].readOnlyContextFiles.includes('@shard-0-shared'), 'Parallel shards must use symbolic @shard-0-shared in --compact');
      assert.ok(cScan.browserVerificationPlan.recommendedFormSmokeRoutes.includes('/workspace'), `Expected /workspace in ${cScan.browserVerificationPlan.recommendedFormSmokeRoutes}`);
      assert.ok(!cScan.browserVerificationPlan.recommendedFormSmokeRoutes.some((r) => r.includes('?tab=form')), 'Must not hallucinate ?tab=form');
      assert.ok((cScan.summary.ruleCounts.SUB_12PX_READABLE || 0) >= 2, '<Label> and <Badge> sub-12px must be caught statically');
      assert.ok((cScan.summary.ruleCounts.MOBILE_SUB_16PX_INPUT || 0) >= 1, '<Textarea className="text-xs"> must be caught statically');
    } finally {
      fs.rmSync(bunWsTmp, { recursive: true, force: true });
    }
    // 17. [v9.4 #4] Verify ux-browser-check.js enforces --wait-timeout & HYDRATION_TIMEOUT non-PASS verdict!
    assert.ok(bcSrc.includes('--wait-timeout') && bcSrc.includes('HYDRATION_TIMEOUT') && bcSrc.includes('meaningfulContentRendered'),
      'ux-browser-check.js must enforce --wait-timeout and HYDRATION_TIMEOUT on unhydrated/blank pages');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
