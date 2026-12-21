#!/usr/bin/env node
/**
 * ux-browser-check.js - Modular Opt-In Browser Live-Resize, Direct-Sibling
 * Overlap, Long-Task Jank & Stitched Contact-Sheet Checker (Playwright/Puppeteer/Native CDP).
 */

import fs from 'node:fs';
import path from 'node:path';
import { SKILL_VERSION } from './lib/catalog.js';
import { createUnifiedSession } from './lib/cdp-session.js';

const HELP_TEXT = `ux-browser-check (v${SKILL_VERSION}) - Opt-In Live-Resize, Jank & Visual Contact-Sheet Helper
(Supports Playwright, Puppeteer, or Zero-Dependency Native Chrome/Chromium CDP)

Usage:
  node scripts/ux-browser-check.js --url <http://localhost:PORT> [options]

Options:
  --url <url>             Base URL of the running local web app (required)
  --routes <csv>          Comma-separated relative routes for cross-route parity (default: "/")
  --dom-only              Low-token mode (DEFAULT): measure overflow, direct-sibling overlap,
                          modal clipping & Long-Task jank; outputs compact JSON, 0 images
  --with-screenshots      Full visual mode: saves distinct viewport/route PNGs (never overwrites
                          shot.png) and stitches 1 combined contact-sheet.png for vision_analyze
  --out-dir <dir>         Output directory for screenshots (default: ".ux/browser-check")
  --card-selector <css>   Optional CSS selector for cross-route entity card crops
  --cdp-ws <wsUrl>        Optional existing Chrome DevTools page WebSocket URL
  --wait-ms <n>           Settle wait in ms after navigation/resize (default: 350)
  -h, --help              Show this help message and exit
`;

const VIEWPORT_SEQUENCE = [
  { label: 'desktop-1440x900', width: 1440, height: 900 },
  { label: 'half-width-768x800', width: 768, height: 800 },
  { label: 'half-height-1280x560', width: 1280, height: 560 }
];

const INJECT_PERF_OBSERVER = `
(() => {
  window.__uxPerf = { longTaskCount: 0, maxLongTaskMs: 0, totalBlockingMs: 0, worstFrameGapMs: 0 };
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__uxPerf.longTaskCount += 1;
          if (entry.duration > window.__uxPerf.maxLongTaskMs) window.__uxPerf.maxLongTaskMs = Math.round(entry.duration * 10) / 10;
          window.__uxPerf.totalBlockingMs += Math.max(0, entry.duration - 50);
        }
      });
      obs.observe({ entryTypes: ['longtask'] });
    } catch (e) {}
  }
  let lastFrame = performance.now();
  function tick(now) {
    const gap = now - lastFrame;
    if (gap > window.__uxPerf.worstFrameGapMs) window.__uxPerf.worstFrameGapMs = Math.round(gap * 10) / 10;
    lastFrame = now;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
`;

const MEASURE_DOM_SCRIPT = `
((cardSelector) => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const horizontalOverflowPx = Math.max(0, document.documentElement.scrollWidth - vw);
  const siblingOverlaps = [];
  const containers = document.querySelectorAll('main, section, ul, ol, [role="list"], [role="grid"], div');
  for (const parent of containers) {
    if (siblingOverlaps.length >= 8) break;
    const style = window.getComputedStyle(parent);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const children = Array.from(parent.children).filter((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      if (cs.position === 'absolute' || cs.position === 'fixed' || cs.position === 'sticky') return false;
      const r = el.getBoundingClientRect();
      return r.width > 24 && r.height > 20;
    });
    if (children.length < 2 || children.length > 80) continue;
    for (let i = 0; i < Math.min(children.length, 30); i++) {
      const a = children[i].getBoundingClientRect();
      for (let j = i + 1; j < Math.min(children.length, 30); j++) {
        const b = children[j].getBoundingClientRect();
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ix > 6 && iy > 6) {
          siblingOverlaps.push({ parentTag: parent.tagName.toLowerCase(), childA: children[i].tagName.toLowerCase(), childB: children[j].tagName.toLowerCase(), overlapPx: [Math.round(ix), Math.round(iy)] });
          if (siblingOverlaps.length >= 8) break;
        }
      }
    }
  }
  const clippedModals = [];
  for (const m of document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open], .ant-modal')) {
    const cs = window.getComputedStyle(m);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = m.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && (r.bottom > vh + 4 || r.top < -4)) {
      clippedModals.push({ tag: m.tagName.toLowerCase(), top: Math.round(r.top), bottom: Math.round(r.bottom), viewportH: vh });
    }
  }
  let cardAnatomy = null;
  if (cardSelector) {
    const card = document.querySelector(cardSelector);
    if (card) {
      const cr = card.getBoundingClientRect();
      const img = card.querySelector('img, video');
      const ir = img ? img.getBoundingClientRect() : null;
      cardAnatomy = {
        cardSize: [Math.round(cr.width), Math.round(cr.height)],
        mediaAspectRatio: ir && ir.height > 0 ? Math.round((ir.width / ir.height) * 100) / 100 : null,
        buttonCount: card.querySelectorAll('button, [role="button"]').length
      };
    }
  }
  const parseRgba = (s) => {
    const m = String(s || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1] : [0, 0, 0, 0];
  };
  const blend = (fg, bg) => {
    const a = fg[3];
    return [Math.round(fg[0] * a + bg[0] * (1 - a)), Math.round(fg[1] * a + bg[1] * (1 - a)), Math.round(fg[2] * a + bg[2] * (1 - a))];
  };
  const lum = (rgb) => {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };
  const cr = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const camouflagedControls = [];
  for (const btn of Array.from(document.querySelectorAll('button, [role="button"]')).slice(0, 60)) {
    if (camouflagedControls.length >= 8 || btn.disabled) continue;
    const cs = window.getComputedStyle(btn);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || cs.position === 'absolute' || cs.position === 'fixed') continue;
    const fg = parseRgba(cs.backgroundColor);
    if (fg[3] === 0) continue; // intentional transparent ghost button
    if (btn.querySelector('img, video')) continue;
    let anc = btn.parentElement;
    let parentBg = [15, 23, 42];
    while (anc) {
      const pRgba = parseRgba(window.getComputedStyle(anc).backgroundColor);
      if (pRgba[3] >= 0.85) { parentBg = [pRgba[0], pRgba[1], pRgba[2]]; break; }
      anc = anc.parentElement;
    }
    const fillC = cr(blend(fg, parentBg), parentBg);
    const bWidth = parseFloat(cs.borderTopWidth || '0');
    const bC = bWidth > 0 ? cr(blend(parseRgba(cs.borderTopColor), parentBg), parentBg) : 1.0;
    const darkBg = lum(parentBg) <= 0.08;
    if (fillC < (darkBg ? 1.32 : 1.08) && bC < (darkBg ? 2.20 : 1.40)) {
      camouflagedControls.push({ text: (btn.innerText || '').trim().slice(0, 24), fillContrast: Math.round(fillC * 100) / 100, borderContrast: Math.round(bC * 100) / 100 });
    }
  }
  const perf = window.__uxPerf || { longTaskCount: 0, maxLongTaskMs: 0, totalBlockingMs: 0, worstFrameGapMs: 0 };
  return {
    viewport: [vw, vh],
    horizontalOverflowPx,
    siblingOverlapCount: siblingOverlaps.length,
    siblingOverlaps,
    clippedModalCount: clippedModals.length,
    clippedModals,
    camouflagedControlCount: camouflagedControls.length,
    camouflagedControls,
    cardAnatomy,
    jankMetrics: {
      longTaskCount: perf.longTaskCount,
      maxLongTaskMs: perf.maxLongTaskMs,
      totalBlockingMs: Math.round(perf.totalBlockingMs * 10) / 10,
      worstFrameGapMs: perf.worstFrameGapMs
    }
  };
})
`;

function sanitizeSlug(str) {
  return str.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'root';
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(HELP_TEXT);
    return;
  }
  const urlIdx = args.indexOf('--url');
  if (urlIdx === -1 || !args[urlIdx + 1]) {
    console.error(JSON.stringify({ error: 'Missing required --url <http://localhost:PORT>' }));
    process.exit(1);
  }

  const baseUrl = args[urlIdx + 1].replace(/\/+$/, '');
  const routesIdx = args.indexOf('--routes');
  const routes = routesIdx !== -1 && args[routesIdx + 1] ? args[routesIdx + 1].split(',').map((s) => s.trim()).filter(Boolean) : ['/'];
  const withScreenshots = args.includes('--with-screenshots');
  const outIdx = args.indexOf('--out-dir');
  const outDir = path.resolve(outIdx !== -1 && args[outIdx + 1] ? args[outIdx + 1] : '.ux/browser-check');
  const cardIdx = args.indexOf('--card-selector');
  const cardSelector = cardIdx !== -1 && args[cardIdx + 1] ? args[cardIdx + 1] : '[data-entity-card], article, .ant-card';
  const cdpWsIdx = args.indexOf('--cdp-ws');
  const explicitCdpWs = cdpWsIdx !== -1 && args[cdpWsIdx + 1] ? args[cdpWsIdx + 1] : null;
  const waitIdx = args.indexOf('--wait-ms');
  const waitMs = waitIdx !== -1 && args[waitIdx + 1] ? Number(args[waitIdx + 1]) : 350;

  const session = await createUnifiedSession(process.cwd(), explicitCdpWs);
  if (!session) {
    console.log(JSON.stringify({ status: 'skipped-no-browser-driver', message: 'No local playwright, puppeteer, or Chrome/Chromium binary found.' }, null, 2));
    return;
  }
  if (withScreenshots) fs.mkdirSync(outDir, { recursive: true });

  const capturedPanels = [];
  const resizeChecks = [];
  const routeParityChecks = [];
  try {
    await session.addInitScript(INJECT_PERF_OBSERVER);
    const primaryRoute = routes[0].startsWith('/') ? routes[0] : `/${routes[0]}`;
    await session.setViewport(VIEWPORT_SEQUENCE[0].width, VIEWPORT_SEQUENCE[0].height);
    await session.goto(`${baseUrl}${primaryRoute}`);
    await new Promise((r) => setTimeout(r, waitMs));

    for (const vp of VIEWPORT_SEQUENCE) {
      await session.setViewport(vp.width, vp.height);
      await new Promise((r) => setTimeout(r, waitMs));
      const metrics = await session.evaluate(`${MEASURE_DOM_SCRIPT}(${JSON.stringify(cardSelector)})`);
      let screenshotFile = null;
      if (withScreenshots) {
        screenshotFile = path.join(outDir, `resize-${vp.label}.png`);
        const buf = await session.screenshot(screenshotFile, false);
        capturedPanels.push({ title: `Live Resize (0-reload): ${vp.label} (${primaryRoute})`, b64: Buffer.from(buf).toString('base64') });
      }
      resizeChecks.push({ step: vp.label, screenshotFile, ...(metrics || {}) });
    }

    if (routes.length > 1) {
      await session.setViewport(1440, 900);
      for (let idx = 0; idx < routes.length; idx++) {
        const rt = routes[idx].startsWith('/') ? routes[idx] : `/${routes[idx]}`;
        await session.goto(`${baseUrl}${rt}`);
        await new Promise((r) => setTimeout(r, waitMs));
        const metrics = await session.evaluate(`${MEASURE_DOM_SCRIPT}(${JSON.stringify(cardSelector)})`);
        let screenshotFile = null;
        if (withScreenshots) {
          screenshotFile = path.join(outDir, `parity-${idx + 1}-${sanitizeSlug(rt)}.png`);
          const buf = await session.screenshot(screenshotFile, false);
          capturedPanels.push({ title: `Route Parity: ${rt}`, b64: Buffer.from(buf).toString('base64') });
        }
        routeParityChecks.push({ route: rt, screenshotFile, ...(metrics || {}) });
      }
    }

    let contactSheetPath = null;
    if (withScreenshots && capturedPanels.length > 0) {
      contactSheetPath = path.join(outDir, 'contact-sheet.png');
      const totalH = Math.ceil(capturedPanels.length / 2) * 540 + 80;
      const cardsHtml = capturedPanels.map((p) => `
        <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="color:#f8fafc;font:600 14px/1.3 system-ui,sans-serif;">${p.title}</div>
          <img src="data:image/png;base64,${p.b64}" style="width:100%;height:auto;border-radius:6px;border:1px solid #1e293b;" />
        </div>
      `).join('');
      await session.setViewport(1600, totalH);
      await session.setHtml(`<!doctype html><html><body style="margin:0;padding:20px;background:#020617;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;">${cardsHtml}</body></html>`);
      await new Promise((r) => setTimeout(r, 150));
      await session.screenshot(contactSheetPath, true);
    }

    const hasFailures = resizeChecks.some((c) => (c.horizontalOverflowPx || 0) > 2 || (c.siblingOverlapCount || 0) > 0 || (c.clippedModalCount || 0) > 0 || (c.camouflagedControlCount || 0) > 0 || (c.jankMetrics?.maxLongTaskMs || 0) > 200) ||
      routeParityChecks.some((c) => (c.horizontalOverflowPx || 0) > 2 || (c.siblingOverlapCount || 0) > 0);

    console.log(JSON.stringify({
      driver: session.driverName,
      mode: withScreenshots ? 'with-screenshots' : 'dom-only',
      verdict: hasFailures ? 'ISSUES_DETECTED' : 'PASS',
      contactSheetPath,
      resizeChecks,
      routeParityChecks
    }, null, 2));
  } finally {
    await session.close();
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ error: String(err?.message || err) }));
  process.exit(1);
});
