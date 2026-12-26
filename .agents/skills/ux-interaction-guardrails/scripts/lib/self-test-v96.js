import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function runV96EnterpriseSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v96_suite_'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp });
    execFileSync('git', ['config', 'user.email', 'v96@example.com'], { cwd: tmp });
    execFileSync('git', ['config', 'user.name', 'V96Test'], { cwd: tmp });

    fs.mkdirSync(path.join(tmp, 'src', 'locales'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'en.json'), JSON.stringify({ 'common.ok': 'OK' }, null, 2));
    fs.writeFileSync(path.join(tmp, 'src', 'locales', 'zh-TW.json'), JSON.stringify({ 'common.ok': '確定' }, null, 2));
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v96-enterprise-app', type: 'module',
      scripts: { lint: 'node fake-head-lint.js' },
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', 'react-i18next': '^15.0.0' }
    }));
    // Linter counts occurrences of 'LINT_WARN_TOKEN' across src/ so dirty tree vs clean HEAD differs deterministically!
    fs.writeFileSync(path.join(tmp, 'fake-head-lint.js'),
      "import fs from 'node:fs'; const s = fs.readFileSync('src/pages/RegionAndThemePage.tsx', 'utf8'); console.log(`0 errors, ${(s.match(/LINT_WARN_TOKEN/g)||[]).length} warnings`);\n");

    // [Check 30 & 31] Region-aware MULTI_PRIMARY_CTA (TabsContent + two separate <form> + <Modal> footer = 0 FP!)
    // AND isDarkMode ternary on className + inline hex = 0 FP!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'RegionAndThemePage.tsx'), `import { useTranslation } from 'react-i18next';
// LINT_WARN_TOKEN (1 committed warning in HEAD)
export function RegionAndThemePage({ isDarkMode, activeTab }) {
  const { t } = useTranslation();
  return (
    <div className={isDarkMode ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}>
      <TabsContent value="profile">
        <form>
          <button type="submit" className="bg-indigo-600 text-white">{t('profile.save')}</button>
        </form>
      </TabsContent>
      <TabsContent value="security">
        <form>
          <button type="submit" className="bg-indigo-600 text-white">{t('security.update')}</button>
        </form>
      </TabsContent>
      <Modal open={activeTab === 'confirm'}>
        <div className="flex gap-2">
          <button type="button" className="bg-indigo-600 text-white">{t('modal.confirm')}</button>
        </div>
      </Modal>
      <button
        type="button"
        className={isDarkMode ? 'bg-slate-700 text-slate-100 border border-slate-500' : 'bg-slate-100 text-slate-800 border border-slate-300'}
        style={{ color: isDarkMode ? '#e2e8f0' : '#334155' }}
      >
        {t('theme.adaptive')}
      </button>
    </div>
  );
}
`);

    // [Check 32] Project i18n hardcoded string + customRules + disposition inheritance target!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'ConventionTargetPage.tsx'), `import { useTranslation } from 'react-i18next';
export function ConventionTargetPage({ isDarkMode }) {
  const { t } = useTranslation();
  return (
    <div className={isDarkMode ? 'bg-slate-900' : 'bg-white'}>
      <aside className="w-80">{t('sidebar.title')}</aside>
      <button type="button" className={isDarkMode ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 border border-slate-300 text-slate-800'} data-legacy- track="raw">儲存變更</button>
    </div>
  );
}
`);

    execFileSync('git', ['add', '.'], { cwd: tmp });
    execFileSync('git', ['commit', '-q', '-m', 'clean-head-with-1-warn'], { cwd: tmp });

    // Configure customRules + enforceI18n in .ux/env-profile.json
    const probeRes = runJson(['--probe', tmp], tmp);
    const profP = probeRes.savedProfilePath;
    const prof = JSON.parse(fs.readFileSync(profP, 'utf8'));
    prof.conventionsConfig = { enforceI18n: true, enforceDualThemeTokens: false };
    prof.customRules = [{
      id: 'PROJECT_FORBID_RAW_TRACK_ATTR',
      severity: 'medium',
      target: 'jsx-tag',
      pattern: 'data-legacy-\\s*track=',
      fixHint: 'Use useAnalytics() hook instead of data-legacy-track attribute.'
    }];
    fs.writeFileSync(profP, JSON.stringify(prof, null, 2));

    const scan1 = runJson(['--compact'], tmp);
    // RegionAndThemePage MUST have 0 MULTI_PRIMARY_CTA and 0 contrast FPs!
    assert.equal(scan1.summary.ruleCounts.MULTI_PRIMARY_CTA || 0, 0, 'Separate TabsContent/forms/Modal must NOT false-fire MULTI_PRIMARY_CTA');
    assert.equal(scan1.summary.ruleCounts.SURFACE_CAMOUFLAGE_CONTROL || 0, 0, 'isDarkMode ternary button must NOT false-fire SURFACE_CAMOUFLAGE_CONTROL');
    assert.equal(scan1.summary.ruleCounts.THEME_LOW_CONTRAST_TEXT || 0, 0, 'isDarkMode ternary hex/classes must NOT false-fire THEME_LOW_CONTRAST_TEXT');
    // ConventionTargetPage MUST fire I18N_HARDCODED_UI_STRING + PROJECT_FORBID_RAW_TRACK_ATTR + RIGID_WIDE_PANEL!
    assert.equal(scan1.summary.ruleCounts.I18N_HARDCODED_UI_STRING, 1, 'Expected I18N_HARDCODED_UI_STRING to catch hardcoded CJK button text');
    assert.equal(scan1.summary.ruleCounts.PROJECT_FORBID_RAW_TRACK_ATTR, 1, 'Expected customRules to catch custom JSX pattern');
    assert.ok(scan1.sharedWriteFiles.includes('src/locales/en.json') && scan1.sharedWriteFiles.includes('src/locales/zh-TW.json'), 'sharedWriteFiles must list locale files');

    // [Check 33] Dirty the working tree with 3 extra LINT_WARN_TOKENs BEFORE --start-session -> baseline MUST still measure clean HEAD (1 warning, NOT 4)!
    fs.appendFileSync(path.join(tmp, 'src', 'pages', 'RegionAndThemePage.tsx'), '// LINT_WARN_TOKEN LINT_WARN_TOKEN LINT_WARN_TOKEN\n');
    const ss = runJson(['--start-session'], tmp);
    assert.equal(ss.gateBaselineCaptured, true);
    const ledAfterStart = JSON.parse(fs.readFileSync(path.join(tmp, '.ux', 'audit-ledger.json'), 'utf8'));
    const lintBase = Object.values(ledAfterStart.qualityGateBaseline.gates)[0];
    assert.equal(ledAfterStart.qualityGateBaseline.captureSource, 'ephemeral-clean-head-worktree', 'Dirty tree must measure clean git archive HEAD');
    assert.equal(lintBase.warningCount, 1, `Expected HEAD baseline warningCount === 1 (not dirty 4), got ${lintBase.warningCount}`);
    // Running --run-gates while dirty tree has 4 warnings (> HEAD 1 warning) MUST block!
    let dirtyBlocked = false;
    try { execFileSync(process.execPath, [UX_SCAN, '--run-gates'], { cwd: tmp, stdio: 'pipe' }); } catch { dirtyBlocked = true; }
    assert.equal(dirtyBlocked, true, '--run-gates must detect +3 warnings vs clean HEAD baseline');
    // Restore RegionAndThemePage.tsx back to clean HEAD -> --run-gates passes!
    execFileSync('git', ['checkout', '--', 'src/pages/RegionAndThemePage.tsx'], { cwd: tmp });
    assert.equal(runJson(['--run-gates'], tmp).ratchetPass, true);

    // [Check 36] Strict Subagent & Judge Schema Validator MUST reject placeholder paths ("a.tsx"), "<reason>", "TBD", and unknown status!
    const badVf = path.join(tmp, '.ux', 'bad-verdicts.json');
    fs.writeFileSync(badVf, JSON.stringify({
      judgePassFiles: ['a.tsx'],
      judgeNotes: 'TBD',
      results: [{ file: 'src/pages/RegionAndThemePage.tsx', status: 'FALSE_POSITIVE', dispositionReason: '<reason >=12 chars>' }]
    }));
    let schemaRejected = false;
    try {
      execFileSync(process.execPath, [UX_SCAN, '--verdicts-file', badVf], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      schemaRejected = true;
      const parsedErr = JSON.parse(err.stdout);
      assert.equal(parsedErr.errorCode, 'VERDICT_SCHEMA_INVALID_REAUDIT_REQUIRED');
      assert.equal(parsedErr.reAuditRequired, true);
      assert.ok(parsedErr.reAuditActors.includes('final-judge'));
    }
    assert.equal(schemaRejected, true, 'Placeholder Judge/Subagent JSON must be rejected');

    // [Check 34 & 35] First record FALSE_POSITIVE on RIGID_WIDE_PANEL (while fixing i18n + custom rule & delegating sharedWriteProposals to locales/*.json),
    // THEN edit ConventionTargetPage.tsx again and submit plain status: "PASS" WITHOUT re-sending dispositionReason -> auto-inherits RIGID_WIDE_PANEL disposition!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'ConventionTargetPage.tsx'), `import { useTranslation } from 'react-i18next';
export function ConventionTargetPage({ isDarkMode }) {
  const { t } = useTranslation();
  return (
    <div className={isDarkMode ? 'bg-slate-900' : 'bg-white'}>
      <aside className="w-80">{t('sidebar.title')}</aside>
      <button type="button" className={isDarkMode ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 border border-slate-300 text-slate-800'}>{t('actions.saveChanges')}</button>
    </div>
  );
}
`);
    const goodVf = path.join(tmp, '.ux', 'verdicts.json');
    fs.writeFileSync(goodVf, JSON.stringify({
      sharedWriteProposals: [
        { targetFile: 'src/locales/en.json', op: 'json-merge', entries: { 'actions.saveChanges': 'Save Changes' } },
        { targetFile: 'src/locales/zh-TW.json', op: 'json-merge', entries: { 'actions.saveChanges': '儲存變更' } }
      ],
      results: [
        { file: 'src/pages/ConventionTargetPage.tsx', status: 'FALSE_POSITIVE', rules: ['RIGID_WIDE_PANEL'], dispositionReason: 'Desktop split-pane sidebar intentionally fixed at 320px inside collapsible shell' },
        { file: 'src/pages/RegionAndThemePage.tsx', status: 'PASS', summary: 'Verified clean region & theme ternary page' }
      ]
    }));
    const v1 = runJson(['--verdicts-file', goodVf], tmp);
    assert.equal(v1.ok, true);
    assert.equal(v1.sharedWriteReport.appliedFileCount, 2, 'Lead --verdicts-file must merge sharedWriteProposals into both locale files');
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'src', 'locales', 'zh-TW.json'), 'utf8'))['actions.saveChanges'], '儲存變更');

    // Now edit ConventionTargetPage.tsx (changing its SHA-1!) while <aside className="w-80"> remains, and commit plain status: "PASS" (0 manual reason)!
    fs.appendFileSync(path.join(tmp, 'src', 'pages', 'ConventionTargetPage.tsx'), '// subsequent edit changing SHA-1\n');
    const vfix = runJson(['--verify-fix', 'src/pages/ConventionTargetPage.tsx'], tmp);
    assert.equal(vfix.staticFixClean, true, '--verify-fix must suppress previously disposed FALSE_POSITIVE rule on same file');
    // Also verify JUDGE_FAIL maps to blocking OPEN_ISSUES (never falls through to PASS), then sign off with JUDGE_PASS!
    fs.writeFileSync(goodVf, JSON.stringify({
      results: [{ file: 'src/pages/ConventionTargetPage.tsx', status: 'JUDGE_FAIL', notes: 'Final Judge flagged missing aria check during simulation' }]
    }));
    runJson(['--verdicts-file', goodVf], tmp);
    const ledFail = JSON.parse(fs.readFileSync(path.join(tmp, '.ux', 'audit-ledger.json'), 'utf8'));
    assert.equal(ledFail.entries['src/pages/ConventionTargetPage.tsx'].status, 'OPEN_ISSUES', 'JUDGE_FAIL must re-open status to OPEN_ISSUES');

    fs.writeFileSync(goodVf, JSON.stringify({
      judgePassFiles: ['src/pages/ConventionTargetPage.tsx', 'src/pages/RegionAndThemePage.tsx'],
      judgeNotes: 'Final Judge verified R1-R6 i18n keys, region CTAs, and inherited RIGID_WIDE_PANEL disposition',
      results: [{ file: 'src/pages/ConventionTargetPage.tsx', status: 'PASS', modified: true, summary: 'Updated page cleanly while inheriting prior RIGID_WIDE_PANEL disposition' }]
    }));
    const v2 = runJson(['--verdicts-file', goodVf], tmp);
    assert.equal(v2.ok, true, 'Plain PASS commit must inherit prior ruleDispositions[RIGID_WIDE_PANEL] automatically');
    const conv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], tmp);
    assert.equal(conv.converged, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
