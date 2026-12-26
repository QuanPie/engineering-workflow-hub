#!/usr/bin/env node
/**
 * ux-self-test.js - Zero-dependency built-in smoke & structural health self-test.
 * Run via: node scripts/ux-self-test.js (or node scripts/ux-scan.js --self-test) before any release!
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runV90ToV94CoreSelfTests } from './lib/self-test-v90-v94.js';
import { runV96EnterpriseSelfTests } from './lib/self-test-v96.js';
import { runV97CrossProjectSelfTests } from './lib/self-test-v97.js';
import { runV98PipelineFrictionSelfTests } from './lib/self-test-v98.js';
import { runV99DaytimeContrastSelfTests } from './lib/self-test-v99.js';
import { runV100ProductionFeedbackSelfTests } from './lib/self-test-v100.js';
import { runV101FieldFeedbackSelfTests } from './lib/self-test-v101.js';
import { runV102FieldFeedbackSelfTests } from './lib/self-test-v102.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UX_SCAN = path.join(__dirname, 'ux-scan.js');
const UX_BCHECK = path.join(__dirname, 'ux-browser-check.js');

function runJson(args, cwd) {
  const out = execFileSync(process.execPath, [UX_SCAN, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out);
}

function verifyInternalModuleHealth() {
  const jsFiles = [];
  for (const dir of [__dirname, path.join(__dirname, 'lib')]) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.isFile() && ent.name.endsWith('.js')) jsFiles.push(path.join(dir, ent.name));
    }
  }
  const graph = new Map();
  for (const fp of jsFiles) {
    const rel = path.relative(__dirname, fp).replace(/\\/g, '/');
    const txt = fs.readFileSync(fp, 'utf8');
    const lines = txt.split(/\r?\n/);
    if (lines[lines.length - 1] === '') lines.pop();
    const blankCount = lines.filter((l) => l.trim() === '').length;
    const blankPct = (blankCount / Math.max(1, lines.length)) * 100;
    assert.ok(lines.length <= 265, `Module line cap exceeded on scripts/${rel}: ${lines.length}L > 265L`);
    assert.ok(blankPct >= 3.5, `Zero-blank cramming detected on scripts/${rel}: ${blankPct.toFixed(1)}% < 3.5%`);

    const deps = [];
    for (const m of txt.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      deps.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
    }
    graph.set(rel, deps);
  }

  const visited = new Set();
  const walkDag = (node, chain) => {
    for (const nxt of (graph.get(node) || [])) {
      assert.ok(!chain.includes(nxt), `ESM circular import detected: ${[...chain, nxt].join(' -> ')}`);
      if (!visited.has(nxt)) walkDag(nxt, [...chain, nxt]);
    }
    visited.add(node);
  };
  for (const n of graph.keys()) walkDag(n, [n]);
}

function runV95PipelineSelfTests(UX_SCAN, runJson) {
    // 18. [v9.5 #1] Pre-shard migration sync + pinned .ux/shard-plan.json + SHARD_NOT_FOUND_ABORT anti-freelance directive!
    const migTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_v95_suite_'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: migTmp });
      execFileSync('git', ['config', 'user.email', 'selftest@example.com'], { cwd: migTmp });
      execFileSync('git', ['config', 'user.name', 'SelfTest'], { cwd: migTmp });
      fs.mkdirSync(path.join(migTmp, 'src', 'pages'), { recursive: true });
      fs.writeFileSync(path.join(migTmp, 'package.json'), JSON.stringify({
        name: 'v95-app',
        scripts: { lint: 'node scripts-fake-lint.js' },
        dependencies: { react: '^19.0.0', antd: '^5.22.0', 'antd-style': '^3.7.0' }
      }));

      // Fake linter emitting 3 pre-existing warnings (exit 0) for [#8] baseline ratchet test!
      fs.writeFileSync(path.join(migTmp, 'scripts-fake-lint.js'),
        "const fs = require('fs'); const s = fs.readFileSync('src/pages/AntdTokenPage.tsx', 'utf8'); console.log('0 errors, ' + (3 + (s.match(/EXTRA_WARN/g)||[]).length) + ' warnings');\n");

      // [#5 & #6] Pure AntD v5 CSS-in-JS project (no Tailwind!) testing AntD token static coverage + token misuse + icon vs text contrast!
      fs.writeFileSync(path.join(migTmp, 'src', 'pages', 'AntdTokenPage.tsx'), `import { Button, theme } from 'antd';
export function AntdTokenPage() {
  const { token } = theme.useToken();
  return (
    <main>
      <Button type="primary">Create</Button>
      <Button type="default">Export</Button>
      <span style={{ color: '#64748b', fontSize: 20 }} className="anticon">Icon3to1Pass</span>
      <p style={{ color: token.colorTextQuaternary, fontSize: token.fontSizeSM - 2 }}>FaintQuaternaryText</p>
    </main>
  );
}\n`);
      for (let k = 1; k <= 6; k++) {
        fs.writeFileSync(path.join(migTmp, 'src', 'pages', `CleanPage${k}.tsx`),
          `import { Button } from 'antd'; export function CleanPage${k}() { const [x, setX] = useState(0); return <section><Button type="default" onClick={() => setX(x + 1)}>Item</Button></section>; }\n`);
      }
      execFileSync('git', ['add', '.'], { cwd: migTmp });
      execFileSync('git', ['commit', '-q', '-m', 'init-v95'], { cwd: migTmp });

      // Seed 4 CleanPages with prior rubricVersion "9.0" -> [#1] --compact shard count BEFORE --migrate-ledger MUST EQUAL shard count AFTER --migrate-ledger!
      runJson(['--probe', migTmp], migTmp);
      runJson(['--mark-audited', 'src/pages/CleanPage1.tsx,src/pages/CleanPage2.tsx,src/pages/CleanPage3.tsx,src/pages/CleanPage4.tsx'], migTmp);
      const ledP = path.join(migTmp, '.ux', 'audit-ledger.json');
      const ledObj = JSON.parse(fs.readFileSync(ledP, 'utf8'));
      for (const k of Object.keys(ledObj.entries)) ledObj.entries[k].rubricVersion = '9.0';
      fs.writeFileSync(ledP, JSON.stringify(ledObj, null, 2));
      const preMigScan = runJson(['--compact'], migTmp);
      assert.ok(preMigScan.auditLedger.ledgerMigrationAlert, 'ledgerMigrationAlert must still fire');

      // [#6] Pure AntD v5 project MUST have staticCoveragePct > 0 (not 0%!) and catch colorTextQuaternary + fontSizeSM - 2, while 3.6:1 icon passes!
      assert.ok(preMigScan.opticalCoverage.staticCoveragePct >= 80, `Expected AntD token staticCoveragePct >= 80%, got ${preMigScan.opticalCoverage.staticCoveragePct}%`);
      assert.equal(preMigScan.opticalCoverage.r6StaticMode, 'ANTD_V5_TOKEN_SEMANTIC');
      assert.equal(preMigScan.summary.ruleCounts.THEME_LOW_CONTRAST_TEXT, 1, 'Only colorTextQuaternary prose fails; >=3:1 icon passes');
      assert.equal(preMigScan.summary.ruleCounts.SUB_12PX_READABLE, 1, 'token.fontSizeSM - 2 must fire SUB_12PX_READABLE');
      runJson(['--migrate-ledger'], migTmp);
      const postMigScan = runJson(['--compact'], migTmp);
      assert.deepEqual(preMigScan.shards.map((s) => s.shardId), postMigScan.shards.map((s) => s.shardId),
        'Shard IDs before and after --migrate-ledger MUST be 100% identical');

      // [#1 & #8] --start-session pins .ux/shard-plan.json AND captures pre-existing 3-warning lint baseline!
      const ss = runJson(['--start-session'], migTmp);
      assert.equal(ss.gateBaselineCaptured, true);
      assert.ok(fs.existsSync(path.join(migTmp, '.ux', 'shard-plan.json')));
      const missingShard = JSON.parse(execFileSync(process.execPath, [UX_SCAN, '--shard-context', 'shard-99'], { cwd: migTmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).toString() || '{}');
      assert.fail('Expected non-zero exit on missing shard-99');
    } catch (e) {
      if (e?.stdout) {
        const errObj = JSON.parse(e.stdout);
        assert.equal(errObj.errorCode, 'SHARD_NOT_FOUND_ABORT');
        assert.ok(errObj.subagentDirective.includes('NEVER pick or audit another shard'));
      } else {
        throw e;
      }
    }

    // Continue v9.5 checks inside migTmp: [#2] Mode B CONFIRMED_DEFECT + [#3] Verdict conflict deduplication + [#9] --summary + [#8] --run-gates + [#7] Lite Mechanical Judge!
    try {
      const vf = path.join(migTmp, '.ux', 'verdicts.json');

      // [#2 & #3] Submit duplicate conflicting verdicts on AntdTokenPage.tsx (PASS vs CONFIRMED_DEFECT) -> CONFIRMED_DEFECT wins and Mode B converges!
      fs.writeFileSync(vf, JSON.stringify({
        results: [
          { file: 'src/pages/AntdTokenPage.tsx', status: 'FALSE_POSITIVE', dispositionReason: 'Duplicate accidental low-rank verdict' },
          { file: 'src/pages/AntdTokenPage.tsx', status: 'CONFIRMED_DEFECT', summary: 'Confirmed quaternary text & sub-12px font token defects' },
          { file: 'src/pages/CleanPage5.tsx', status: 'PASS', summary: 'Clean AntD page 5' },
          { file: 'src/pages/CleanPage6.tsx', status: 'PASS', summary: 'Clean AntD page 6' }
        ]
      }));
      const dedupRes = runJson(['--verdicts-file', vf], migTmp);
      assert.equal(dedupRes.ok, true);
      assert.equal(dedupRes.deduplicatedConflictCount, 1);
      assert.equal(dedupRes.deduplicatedConflicts[0].resolvedStatus, 'OPEN_ISSUES');

      // [#2 & #9] Mode B (--mode audit --summary) MUST converge EXIT=0 with CONFIRMED_DEFECT recorded, in < 700 bytes!
      const rawAuditSum = execFileSync(process.execPath, [UX_SCAN, '--verify-convergence', '--mode', 'audit', '--summary'], { cwd: migTmp, encoding: 'utf8' });
      assert.ok(Buffer.byteLength(rawAuditSum, 'utf8') < 700, `Expected <650B --summary output, got ${Buffer.byteLength(rawAuditSum, 'utf8')}B`);
      const auditSum = JSON.parse(rawAuditSum);
      assert.equal(auditSum.converged, true, 'Mode B must converge cleanly with CONFIRMED_DEFECT');
      assert.equal(auditSum.counts.openIssues, 1);
      // [#8] --run-gates passes when warnings stay <= 3 (pre-existing baseline), and blocks if warnings increase to 5!
      const gateOk = runJson(['--run-gates'], migTmp);
      assert.equal(gateOk.ratchetPass, true);
      let ratchetBlocked = false;
      fs.appendFileSync(path.join(migTmp, 'src', 'pages', 'AntdTokenPage.tsx'), '// EXTRA_WARN EXTRA_WARN\n');
      try {
        execFileSync(process.execPath, [UX_SCAN, '--run-gates'], { cwd: migTmp, stdio: 'pipe' });
      } catch { ratchetBlocked = true; }
      execFileSync('git', ['checkout', '--', 'src/pages/AntdTokenPage.tsx'], { cwd: migTmp });
      assert.equal(ratchetBlocked, true, '--run-gates must block when warning count increases over baseline');
      // [#7] Mechanical-only fixes across 2 files (token & fontSize replacement) -> Lite Mechanical Judge auto-passes G4 WITHOUT needing Final Judge subagent!
      fs.writeFileSync(path.join(migTmp, 'src', 'pages', 'AntdTokenPage.tsx'), `import { Button, theme } from 'antd';
export function AntdTokenPage() {
  const { token } = theme.useToken();
  return (
    <main>
      <Button type="primary">Create</Button>
      <Button type="default">Export</Button>
      <span style={{ color: '#64748b', fontSize: 20 }} className="anticon">Icon3to1Pass</span>
      <p style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>FaintQuaternaryText</p>
    </main>
  );
}\n`);
      fs.writeFileSync(path.join(migTmp, 'src', 'pages', 'CleanPage5.tsx'),
        `import { Button } from 'antd'; export function CleanPage5() { const [x, setX] = useState(0); return <section><Button type="primary" onClick={() => setX(x + 1)}>Item</Button></section>; }\n`);
      fs.writeFileSync(vf, JSON.stringify({
        results: [
          { file: 'src/pages/AntdTokenPage.tsx', status: 'PASS', modified: true, rulesFixed: ['THEME_LOW_CONTRAST_TEXT', 'SUB_12PX_READABLE'], summary: 'Replaced quaternary & sub-12px tokens' },
          { file: 'src/pages/CleanPage5.tsx', status: 'PASS', modified: true, rulesFixed: ['SURFACE_CAMOUFLAGE_CONTROL'], summary: 'Adjusted Button type attribute' }
        ]
      }));
      assert.equal(runJson(['--verdicts-file', vf], migTmp).ok, true);
      const mechConv = runJson(['--verify-convergence', '--mode', 'refactor', '--summary'], migTmp);
      assert.equal(mechConv.converged, true, `Expected mechanical diff to auto-pass G4, got ${JSON.stringify(mechConv)}`);
      assert.equal(mechConv.judgeTier, 'lite-mechanical-auto');
      assert.equal(mechConv.judgeSubagentSaved, true);
    } finally {
      fs.rmSync(migTmp, { recursive: true, force: true });
    }
}

function main() {
  verifyInternalModuleHealth();
  runV90ToV94CoreSelfTests(UX_SCAN, UX_BCHECK, runJson);
  runV95PipelineSelfTests(UX_SCAN, runJson);
  runV96EnterpriseSelfTests(UX_SCAN, runJson);
  runV97CrossProjectSelfTests(UX_SCAN, runJson);
  runV98PipelineFrictionSelfTests(UX_SCAN, runJson);
  runV99DaytimeContrastSelfTests(UX_SCAN, runJson);
  runV100ProductionFeedbackSelfTests(UX_SCAN, runJson);
  runV101FieldFeedbackSelfTests(UX_SCAN, runJson);
  runV102FieldFeedbackSelfTests(UX_SCAN, runJson);
  console.log(JSON.stringify({ selfTest: 'PASS', checksVerified: 91 }));
}

main();
