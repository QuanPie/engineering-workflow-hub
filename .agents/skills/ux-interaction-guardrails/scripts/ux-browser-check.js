#!/usr/bin/env node
/**
 * ux-browser-check.js - Parallel-Subagent-Safe Browser Live-Resize, SPA Hydration Wait,
 * Perceptual Contrast, Multi-Route/Tab Form Smoke, Contention-Safe Jank & Contact-Sheet Runner.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_VERSION } from './lib/catalog.js';
import { createUnifiedSession, discoverLiveLocalUrl } from './lib/cdp-session.js';
import {
  VIEWPORT_SEQUENCE,
  INJECT_PERF_OBSERVER,
  WAIT_FOR_HYDRATION_SCRIPT,
  MEASURE_DOM_SCRIPT,
  sanitizeSlug
} from './lib/browser-page-probes.js';

const HELP_TEXT = `ux-browser-check (v${SKILL_VERSION}) - Parallel Subagent Browser Verification Runner
Usage:
  node scripts/ux-browser-check.js [--discover-url|--url <http://localhost:PORT>] [--shard-id b-shard-1] [options]
Options:
  --discover-url          Auto-probe .ux/env-profile.json detectedPorts & +0..+3 local ports
  --url <url>             Explicit base URL of the running local web app
  --routes <csv>          Comma-separated routes for this shard (default: "/")
  --smoke-forms           Test non-destructive Edit/Create modals across all --routes (+ secondary tabs) for 0 false-dirty prompts
  --wait-selector <css>   Wait for selector to become visible after SPA hydration before measuring/screenshotting
  --wait-timeout <ms>     Max SPA hydration / React.lazy module waterfall timeout in ms (default: 8000)
  --wait-ms <n>           Post-hydration settle wait in ms (default: 500 on goto, 280 on viewport resize)
  --skip-resize           Skip 3-viewport resize loop (use on parallel route-parity / DOM shards)
  --skip-jank             Treat LongTask jank as advisory-only (recommended when >=2 Chrome shards run concurrently)
  --dom-only              Low-token mode (DEFAULT): overflow, overlap, modal clipping, CIE L* contrast, errors; 0 images
  --with-screenshots      Save shard-isolated PNGs + 1 contact-sheet.png inside <out-dir>/<shard-id>/
  --shard-id <id>         Subagent shard ID isolating output artifacts
  --out-dir <dir>         Base output directory (default: ".ux/browser-check")
  --card-selector <css>   CSS selector for cross-route entity card anatomy checks
  --cdp-ws <wsUrl>        Existing Chrome DevTools page WebSocket URL
`;

const SMOKE_FORMS_SCRIPT = `
(async () => {
  const issues = [];
  let totalTriggersTested = 0;
  const EN_OPEN_RE = /^(?:Edit|Create|New|Add|Modify|Update|Configure)\b/i;
  const CJK_OPEN_RE = /(?:\u7de8\u8f2f|\u7f16\u8f91|\u65b0\u589e|\u5efa\u7acb|\u4fee\u6539|\u8a2d\u5b9a|\u8bbe\u7f6e|\u7de8\u96c6|\u65b0\u898f|\u4f5c\u6210|\u8ffd\u52a0|\ucd94\uac00|\uc218\uc815)/;
  const DESTRUCTIVE_RE = /\b(?:Delete|Remove|Purge|Destroy)\b|(?:\u522a\u9664|\u5220\u9664|\u79fb\u9664|\u6e05\u7a7a|\u524a\u9664|\uc0ad\uc81c)/i;
  const EN_CLOSE_RE = /^(?:Cancel|Close|Dismiss)\b/i;
  const CJK_CLOSE_RE = /(?:\u53d6\u6d88|\u95dc\u9589|\u5173\u95ed|\u30ad\u30e3\u30f3\u30bb\u30eb|\u9589\u3058\u308b|\ucde8\uc18c|\ub2eb\uae30)/;
  const DIRTY_WARN_RE = /\b(?:Discard|Unsaved)\b|(?:\u672a\u5132\u5b58|\u672a\u4fdd\u5b58|\u653e\u68c4|\u653e\u5f03|\u7834\u68c4|\uc800\uc7a5\ub418\uc9c0)/i;
  const findTriggers = () => Array.from(document.querySelectorAll('button, [role="button"], [data-ux-smoke-trigger], [aria-haspopup="dialog"]')).filter((b) => {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
    const cs = window.getComputedStyle(b);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const t = (b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
    const tid = (b.getAttribute('data-testid') || '').toLowerCase();
    if (DESTRUCTIVE_RE.test(t) || /delete|remove|destroy/.test(tid)) return false;
    if (b.hasAttribute('data-ux-smoke-trigger') || b.getAttribute('aria-haspopup') === 'dialog') return true;
    if (/(?:edit|create|add|new|modal|drawer)/.test(tid)) return true;
    return EN_OPEN_RE.test(t) || CJK_OPEN_RE.test(t);
  }).slice(0, 3);
  const probeTriggers = async (triggers) => {
    for (const btn of triggers) {
      const visibleDialogs = () => Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], .ant-modal, .ant-drawer, dialog[open]')).filter((d) => {
        const cs = window.getComputedStyle(d);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && d.getBoundingClientRect().height > 20;
      });
      const beforeCount = visibleDialogs().length;
      btn.click();
      await new Promise((r) => setTimeout(r, 260));
      const afterOpen = visibleDialogs();
      if (afterOpen.length <= beforeCount) continue;
      totalTriggersTested += 1;
      const topDialog = afterOpen[afterOpen.length - 1];
      const closeBtn = topDialog.querySelector('.ant-modal-close, .ant-drawer-close, [aria-label="Close" i], [data-testid*="cancel" i], [data-testid*="close" i]') ||
        Array.from(topDialog.querySelectorAll('button')).find((x) => {
          const xt = (x.innerText || x.getAttribute('aria-label') || '').trim();
          return EN_CLOSE_RE.test(xt) || CJK_CLOSE_RE.test(xt);
        });
      if (closeBtn) closeBtn.click();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((r) => setTimeout(r, 260));
      if (visibleDialogs().some((d) => DIRTY_WARN_RE.test(d.innerText || ''))) {
        issues.push({ trigger: (btn.innerText || btn.getAttribute('aria-label') || 'dialog-trigger').trim().slice(0, 30), defect: 'UNTOUCHED_MODAL_FALSE_DIRTY_PROMPT' });
      }
    }
  };
  await probeTriggers(findTriggers());
  // [III.8] If root tab has 0 triggers, auto-hop up to 3 inactive secondary tabs in-place to catch tab-scoped modals/forms!
  if (totalTriggersTested === 0) {
    const inactiveTabs = Array.from(document.querySelectorAll('[role="tab"]:not([aria-selected="true"]), .ant-tabs-tab:not(.ant-tabs-tab-active)')).slice(0, 3);
    for (const tabEl of inactiveTabs) {
      tabEl.click();
      await new Promise((r) => setTimeout(r, 260));
      await probeTriggers(findTriggers());
      if (totalTriggersTested > 0) break;
    }
  }
  return { triggersTested: totalTriggersTested, formSmokeIssues: issues };
})()
`;

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) { process.stdout.write(HELP_TEXT); return; }
  const urlIdx = args.indexOf('--url');
  const allowDiscover = args.includes('--discover-url');
  const smokeForms = args.includes('--smoke-forms');
  let rawBaseUrl = (urlIdx !== -1 && args[urlIdx + 1] && !args[urlIdx + 1].startsWith('--')) ? args[urlIdx + 1] : null;
  if (!rawBaseUrl && allowDiscover) rawBaseUrl = await discoverLiveLocalUrl();
  if (!rawBaseUrl) {
    console.error(JSON.stringify({ error: 'Missing --url <http://localhost:PORT> (or no active local dev server found via --discover-url)' }));
    process.exit(1);
  }
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const shardIdIdx = args.indexOf('--shard-id');
  const shardId = shardIdIdx !== -1 && args[shardIdIdx + 1] ? sanitizeSlug(args[shardIdIdx + 1]) : null;
  const routesIdx = args.indexOf('--routes');
  const routes = routesIdx !== -1 && args[routesIdx + 1] ? args[routesIdx + 1].split(',').map((s) => s.trim()).filter(Boolean) : ['/'];
  const skipResize = args.includes('--skip-resize');
  const skipJank = args.includes('--skip-jank') || skipResize;
  const withScreenshots = args.includes('--with-screenshots');
  const outIdx = args.indexOf('--out-dir');
  const baseOutDir = path.resolve(outIdx !== -1 && args[outIdx + 1] ? args[outIdx + 1] : '.ux/browser-check');
  const outDir = shardId ? path.join(baseOutDir, shardId) : baseOutDir;
  const cardIdx = args.indexOf('--card-selector');
  const cardSelector = cardIdx !== -1 && args[cardIdx + 1] ? args[cardIdx + 1] : '[data-entity-card], article, .ant-card';
  const waitSelIdx = args.indexOf('--wait-selector');
  const waitSelector = waitSelIdx !== -1 && args[waitSelIdx + 1] ? args[waitSelIdx + 1] : null;
  const cdpWsIdx = args.indexOf('--cdp-ws');
  const explicitCdpWs = cdpWsIdx !== -1 && args[cdpWsIdx + 1] ? args[cdpWsIdx + 1] : null;
  const waitTimeoutIdx = args.indexOf('--wait-timeout') !== -1 ? args.indexOf('--wait-timeout') : args.indexOf('--wait-timeout-ms');
  const waitTimeoutMs = waitTimeoutIdx !== -1 && args[waitTimeoutIdx + 1] ? Math.max(500, Number(args[waitTimeoutIdx + 1])) : 8000;
  const waitIdx = args.indexOf('--wait-ms');
  const navWaitMs = waitIdx !== -1 && args[waitIdx + 1] ? Number(args[waitIdx + 1]) : 500;
  const resizeWaitMs = waitIdx !== -1 && args[waitIdx + 1] ? Number(args[waitIdx + 1]) : 280;

  const session = await createUnifiedSession(process.cwd(), explicitCdpWs);
  if (!session) {
    console.log(JSON.stringify({ shardId, resolvedBaseUrl: baseUrl, status: 'skipped-no-browser-driver', message: 'No local playwright, puppeteer, or Chrome/Chromium binary found.' }, null, 2));
    return;
  }
  if (withScreenshots) fs.mkdirSync(outDir, { recursive: true });
  const capturedPanels = [], resizeChecks = [], routeParityChecks = [], hydrationTimeouts = [];
  const gotoAndHydrate = async (fullUrl, routeLabel) => {
    await session.goto(fullUrl);
    const hyd = await session.evaluate(`${WAIT_FOR_HYDRATION_SCRIPT}(${JSON.stringify(waitSelector)}, ${waitTimeoutMs}, ${navWaitMs})`);
    if (hyd?.timedOut) hydrationTimeouts.push({ route: routeLabel, ...hyd });
    return hyd;
  };

  try {
    await session.addInitScript(INJECT_PERF_OBSERVER);
    const primaryRoute = routes[0].startsWith('/') ? routes[0] : `/${routes[0]}`;
    if (!skipResize) {
      await session.setViewport(VIEWPORT_SEQUENCE[0].width, VIEWPORT_SEQUENCE[0].height);
      const primaryHyd = await gotoAndHydrate(`${baseUrl}${primaryRoute}`, primaryRoute);
      for (const vp of VIEWPORT_SEQUENCE) {
        await session.setViewport(vp.width, vp.height);
        await new Promise((r) => setTimeout(r, resizeWaitMs));
        const metrics = await session.evaluate(`${MEASURE_DOM_SCRIPT}(${JSON.stringify(cardSelector)})`);
        let screenshotFile = null;
        if (withScreenshots) {
          screenshotFile = path.join(outDir, `resize-${vp.label}.png`);
          const buf = await session.screenshot(screenshotFile, false);
          capturedPanels.push({ title: `Live Resize (${shardId || 'default'}): ${vp.label} (${primaryRoute})`, b64: Buffer.from(buf).toString('base64') });
        }
        resizeChecks.push({ step: vp.label, route: primaryRoute, ...(primaryHyd?.timedOut ? { hydrationWarning: 'HYDRATION_TIMEOUT', hydration: primaryHyd } : {}), screenshotFile, ...(metrics || {}) });
      }
    }

    if (routes.length > 1 || skipResize) {
      await session.setViewport(1440, 900);
      for (let idx = 0; idx < routes.length; idx++) {
        const rt = routes[idx].startsWith('/') ? routes[idx] : `/${routes[idx]}`;
        const rtHyd = await gotoAndHydrate(`${baseUrl}${rt}`, rt);
        const metrics = await session.evaluate(`${MEASURE_DOM_SCRIPT}(${JSON.stringify(cardSelector)})`);
        let screenshotFile = null;
        if (withScreenshots) {
          screenshotFile = path.join(outDir, `parity-${idx + 1}-${sanitizeSlug(rt)}.png`);
          const buf = await session.screenshot(screenshotFile, false);
          capturedPanels.push({ title: `Route Check (${shardId || 'default'}): ${rt}`, b64: Buffer.from(buf).toString('base64') });
        }
        routeParityChecks.push({ route: rt, ...(rtHyd?.timedOut ? { hydrationWarning: 'HYDRATION_TIMEOUT', hydration: rtHyd } : {}), screenshotFile, ...(metrics || {}) });
      }
    }
    // [P0 #3 & III.8] Always run interactive SMOKE_FORMS_SCRIPT across ALL --routes BEFORE setHtml() renders contact-sheet.png!

    let formSmokeReport = null;
    if (smokeForms) {
      await session.setViewport(1440, 900);
      let totalTriggers = 0;
      const allIssues = [], perRouteTested = [];
      for (const rawRt of routes) {
        const rt = rawRt.startsWith('/') ? rawRt : `/${rawRt}`;
        await gotoAndHydrate(`${baseUrl}${rt}`, rt);
        const rep = await session.evaluate(SMOKE_FORMS_SCRIPT);
        const cnt = rep?.triggersTested || 0;
        totalTriggers += cnt;
        perRouteTested.push({ route: rt, triggersTested: cnt });
        if (Array.isArray(rep?.formSmokeIssues)) allIssues.push(...rep.formSmokeIssues.map((x) => ({ route: rt, ...x })));
      }
      formSmokeReport = { triggersTested: totalTriggers, routesProbed: perRouteTested, formSmokeIssues: allIssues, ...(totalTriggers === 0 ? { warning: '0 dialog/form triggers matched; pass recommendedFormSmokeRoutes from ux-scan --compact via --routes' } : {}) };
    }

    let contactSheetPath = null;
    if (withScreenshots && capturedPanels.length > 0) {
      contactSheetPath = path.join(outDir, 'contact-sheet.png');
      const totalH = Math.ceil(capturedPanels.length / 2) * 540 + 80;
      const cardsHtml = capturedPanels.map((p) => `<div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;"><div style="color:#f8fafc;font:600 14px/1.3 system-ui,sans-serif;">${p.title}</div><img src="data:image/png;base64,${p.b64}" style="width:100%;height:auto;border-radius:6px;border:1px solid #1e293b;" /></div>`).join('');
      await session.setViewport(1600, totalH);
      await session.setHtml(`<!doctype html><html><body style="margin:0;padding:20px;background:#020617;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;">${cardsHtml}</body></html>`);
      await new Promise((r) => setTimeout(r, 150));
      await session.screenshot(contactSheetPath, true);
    }

    const checkFailed = (c) => (c.horizontalOverflowPx || 0) > 2 || (c.siblingOverlapCount || 0) > 0 || (c.clippedModalCount || 0) > 0 || (c.camouflagedControlCount || 0) > 0 || (c.runtimeErrorCount || 0) > 0 || (!skipJank && (c.jankMetrics?.maxLongTaskMs || 0) > 200);
    const hasDomOrFormFailures = Boolean(formSmokeReport?.formSmokeIssues?.length > 0) || resizeChecks.some(checkFailed) || routeParityChecks.some(checkFailed);
    const hasHydrationTimeout = hydrationTimeouts.length > 0;
    const verdict = hasDomOrFormFailures ? 'ISSUES_DETECTED' : (hasHydrationTimeout ? 'HYDRATION_TIMEOUT' : 'PASS');
    console.log(JSON.stringify({
      shardId: shardId || 'default', resolvedBaseUrl: baseUrl, executionActor: 'browser-verification-subagent',
      driver: session.driverName, mode: withScreenshots ? 'with-screenshots' : 'dom-only',
      waitTimeoutMs,
      jankGateMode: skipJank ? 'advisory-concurrent-shard (run 1 solo resize/perf shard for authoritative LongTask gate)' : 'authoritative-solo-shard',
      routesTested: routes, verdict,
      ...(hasHydrationTimeout ? { hydrationTimeouts } : {}),
      ...(formSmokeReport ? { formSmokeReport } : {}), contactSheetPath, resizeChecks, routeParityChecks
    }, null, 2));
    if (hasHydrationTimeout) process.exitCode = 2;

  } finally {
    await session.close();
  }
}
main().catch((err) => {
  console.error(JSON.stringify({ error: String(err?.message || err) }));
  process.exit(1);
});
