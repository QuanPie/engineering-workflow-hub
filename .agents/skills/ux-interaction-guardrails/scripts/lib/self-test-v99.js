/**
 * UX Interaction Guardrails v9.9 self-test suite (Checks 56-63): Daytime / Light-Mode & Dual-Polarity Optical Contrast.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanFile } from './file-scanner.js';

export function runV99DaytimeContrastSelfTests(UX_SCAN, runJson) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v99_light_suite_'));
  try {
    fs.mkdirSync(path.join(tmp, 'src', 'pages'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({
      name: 'v99-daytime-app',
      dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0', antd: '^5.22.0' }
    }));

    // 1. Daytime Light Page containing all classic light-mode contrast regressions previously missed or caused:
    //    - Dark-mode pastel badge leaked onto white surface (`bg-indigo-500/15 text-indigo-200`) -> ~1.33:1!
    //    - Washed-out gray text on tinted light card (`bg-slate-100` + `text-slate-500`) -> ~4.36:1 (<4.5:1)!
    //    - Alpha-faded text on white (`text-slate-900/40`) -> ~2.56:1!
    //    - Chromatic pastel/mid-tone text on white (`text-amber-500`) -> ~2.15:1!
    //    - Solid -500 button with white text (`bg-emerald-500 text-white`) -> ~2.54:1!
    //    - Borderless washed-out light button (`bg-slate-100 text-slate-800` without border) -> 1.09:1 fill!
    //    - Washed-out Daytime input border (`border-slate-300` on `bg-white`, 1.49:1 < 2.2:1) + faint placeholder (`placeholder:text-slate-300`)!
    //    - AntD `token.colorTextTertiary` (~3.35:1 in Light mode) on prose `<p>` + faint inline `rgba(0,0,0,0.4)`!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'DaytimeBrokenPage.tsx'), `import { theme } from 'antd';
export function DaytimeBrokenPage() {
  const { token } = theme.useToken();
  return (
    <main className="bg-white text-slate-900 p-6">
      <span className="bg-indigo-500/15 text-indigo-200 border border-indigo-400/30 px-2 py-0.5 rounded">Leaked Dark Pill</span>
      <div className="bg-slate-100 p-4 rounded-lg">
        <p className="text-slate-500">Washed-out slate-500 on slate-100 card</p>
      </div>
      <p className="text-slate-900/40">Alpha faded daytime text</p>
      <span className="text-amber-500 font-medium">Pending Warning</span>
      <button type="button" className="bg-emerald-500 text-white px-3 py-1.5 rounded">Publish</button>
      <button type="button" className="bg-slate-100 text-slate-800 px-3 py-1.5 rounded">Borderless Light Btn</button>
      <input name="title" placeholder="Enter title" className="text-base bg-white border border-slate-300 placeholder:text-slate-300 px-3 py-1.5" />
      <p style={{ color: token.colorTextTertiary }}>AntD Tertiary Prose Fails Light Mode</p>
      <p style={{ color: 'rgba(0, 0, 0, 0.40)' }}>Faint inline rgba prose</p>
    </main>
  );
}
`);

    // 2. Dual-Theme Page testing `dark:*` branch splitting (previously `if (/dark:text-/.test)` skipped Daytime check,
    //    and `dark:bg-slate-900` tricked `inferFilePolarity` into misclassifying the file as `'dark'`!):
    //    - Good Daytime `text-slate-600 dark:text-slate-400` -> MUST PASS with 0 FP!
    //    - Good dark button on light page (`bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900`) -> MUST PASS with 0 FP!
    //    - Broken Daytime `text-slate-300 dark:text-slate-200` -> MUST FAIL Daytime branch even though `dark:text-slate-200` is present!
    //    - Half-migrated `bg-white text-slate-900 dark:bg-slate-900` (forgot `dark:text-slate-100`!) -> MUST FAIL Dark branch (1.0:1)!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'DualThemeAuditPage.tsx'), `export function DualThemeAuditPage() {
  return (
    <section className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-6">
      <p className="text-slate-600 dark:text-slate-400">Crisp in both Daytime (7.0:1) and Dark (7.0:1)</p>
      <button type="button" className="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 px-4 py-2 rounded">Invert Primary</button>
      <p className="text-slate-300 dark:text-slate-200">Broken Daytime despite dark:text-slate-200</p>
      <div className="bg-white dark:bg-slate-900 p-3">
        <span className="text-slate-900">Forgot dark:text-slate-100</span>
      </div>
    </section>
  );
}
`);

    // 3. Clean High-Contrast Daytime Reference Page -> MUST have ZERO hotspots!
    fs.writeFileSync(path.join(tmp, 'src', 'pages', 'DaytimeCrispPage.tsx'), `export function DaytimeCrispPage() {
  return (
    <main className="bg-white text-slate-900 p-6">
      <h1 className="text-2xl font-bold text-slate-900">Workspace Overview</h1>
      <p className="text-slate-700">Primary description copy at 10.0:1 contrast.</p>
      <p className="text-slate-600">Muted helper metadata at 7.0:1 contrast.</p>
      <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 rounded-full text-xs">Active</span>
      <span className="bg-amber-50 text-amber-800 border border-amber-300 px-2.5 py-0.5 rounded-full text-xs">Review</span>
      <button type="button" className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg">Save</button>
      <button type="button" className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 px-4 py-2 rounded-lg">Export</button>
      <input name="filterQuery" aria-label="Search" placeholder="Filter records" className="text-base bg-white text-slate-900 border border-slate-400 placeholder:text-slate-500 px-3 py-1.5 rounded-md" />
    </main>
  );
}
`);

    // [Check 56] env-probe Daytime tokenRules MUST prescribe text-slate-600 & border-slate-400/500 (never washed-out text-slate-500 or border-slate-300 for inputs!)
    const probe = runJson(['--probe', tmp], tmp);
    assert.ok(probe.profile.tokenRules.recommendedTertiaryText.includes('text-slate-600'));
    assert.ok(probe.profile.tokenRules.recommendedControlBorder.includes('border-slate-400'));

    const prof = probe.profile;
    const broken = scanFile(path.join(tmp, 'src', 'pages', 'DaytimeBrokenPage.tsx'), tmp, prof);
    const dual = scanFile(path.join(tmp, 'src', 'pages', 'DualThemeAuditPage.tsx'), tmp, prof);
    const crisp = scanFile(path.join(tmp, 'src', 'pages', 'DaytimeCrispPage.tsx'), tmp, prof);

    // [Check 57] Leaked dark-mode pastel badge (`bg-indigo-500/15 text-indigo-200`) & `bg-emerald-500 text-white` caught as SEMANTIC_COLOR_POLARITY_CLASH!
    const clashHits = broken.hotspots.filter((h) => h.rule === 'SEMANTIC_COLOR_POLARITY_CLASH');
    assert.ok(clashHits.length >= 2, `Expected >=2 SEMANTIC_COLOR_POLARITY_CLASH hits on DaytimeBrokenPage, got ${JSON.stringify(broken.hotspots)}`);

    // [Check 58 & 59] Optical text contrast catches `text-slate-500` on `bg-slate-100`, `text-slate-900/40`, `text-amber-500`, AntD `colorTextTertiary` prose, and `rgba(0,0,0,0.40)`!
    const textHits = broken.hotspots.filter((h) => h.rule === 'THEME_LOW_CONTRAST_TEXT');
    assert.ok(textHits.reduce((n, h) => n + h.count, 0) >= 5, `Expected >=5 THEME_LOW_CONTRAST_TEXT hits on DaytimeBrokenPage, got ${JSON.stringify(textHits)}`);

    // [Check 60] Borderless `bg-slate-100` Daytime button caught as SURFACE_CAMOUFLAGE_CONTROL & `border-slate-300` input caught as THEME_LOW_CONTRAST_CONTROL_BORDER!
    assert.ok(broken.hotspots.some((h) => h.rule === 'SURFACE_CAMOUFLAGE_CONTROL'), 'Borderless bg-slate-100 button on white must fail SURFACE_CAMOUFLAGE_CONTROL');
    assert.ok(broken.hotspots.some((h) => h.rule === 'THEME_LOW_CONTRAST_CONTROL_BORDER'), 'border-slate-300 input on white must fail THEME_LOW_CONTRAST_CONTROL_BORDER');

    // [Check 61 & 62] DualThemeAuditPage stays `surfacePolarity: 'light'` (not misclassified by dark:bg-slate-900!),
    // passes `text-slate-600 dark:text-slate-400` and `bg-slate-900 text-white`, AND catches `text-slate-300 dark:text-slate-200` + missing `dark:text-slate-100`!
    assert.equal(dual.surfacePolarity, 'light', 'dark:bg-slate-900 must NOT misclassify DualThemeAuditPage base polarity as dark');
    const dualTextHits = dual.hotspots.filter((h) => h.rule === 'THEME_LOW_CONTRAST_TEXT');
    assert.equal(dualTextHits.length, 2, `Expected exactly 2 broken lines on DualThemeAuditPage (0 FP on text-slate-600 dark:text-slate-400), got ${JSON.stringify(dual.hotspots)}`);

    // [Check 63] DaytimeCrispPage has ZERO static hotspots!
    assert.equal(crisp.hotspots.length, 0, `Expected 0 hotspots on DaytimeCrispPage, got ${JSON.stringify(crisp.hotspots)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
