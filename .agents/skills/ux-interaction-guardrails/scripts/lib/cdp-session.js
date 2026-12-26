import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { findExecutableOnPath } from './fs-and-baseline.js';

function findLocalChromeBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const platformPaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ];
  for (const p of platformPaths) {
    if (fs.existsSync(p)) return p;
  }
  for (const cmd of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'msedge']) {
    const found = findExecutableOnPath(cmd);
    if (found) return found;
  }
  return null;
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => { try { resolve(JSON.parse(raw)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(4000, () => { req.destroy(new Error('HTTP JSON timeout')); });
  });
}

function connectStandardWebSocket(wsUrl) {
  return new Promise((resolve, reject) => {
    const WS = globalThis.WebSocket;
    if (typeof WS !== 'function') {
      reject(new Error('Standard WebSocket requires Node 21+ or Playwright/Puppeteer'));
      return;
    }
    const ws = new WS(wsUrl);
    let nextId = 1;
    const pending = new Map();

    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((resFn, rejFn) => {
            pending.set(id, { resFn, rejFn });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { try { ws.close(); } catch {} }
      });
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
        if (msg.id && pending.has(msg.id)) {
          const { resFn, rejFn } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) rejFn(new Error(msg.error.message || JSON.stringify(msg.error)));
          else resFn(msg.result);
        }
      } catch {}
    });
    ws.addEventListener('error', (err) => reject(err?.error || new Error('CDP WebSocket error')));
    ws.addEventListener('close', () => {
      for (const { rejFn } of pending.values()) rejFn(new Error('CDP WebSocket closed'));
      pending.clear();
    });
  });
}

async function launchNativeChromeCdp(explicitWsUrl = null) {
  if (typeof globalThis.WebSocket !== 'function') return null;
  if (explicitWsUrl) {
    const cdp = await connectStandardWebSocket(explicitWsUrl);
    return { cdp, cleanup: async () => cdp.close() };
  }
  const chromeBin = findLocalChromeBinary();
  if (!chromeBin) return null;

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_cdp_profile_'));
  const proc = spawn(chromeBin, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const browserWs = await new Promise((resolve, reject) => {
    let stderrAcc = '';
    const timer = setTimeout(() => reject(new Error('Timed out waiting for DevTools ws://')), 10000);
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      stderrAcc += chunk;
      const m = stderrAcc.match(/DevTools listening on (ws:\/\/[^\s\r\n]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Browser exited (${code})`)); });
  });

  const u = new URL(browserWs);
  const baseHttp = `http://${u.hostname}:${u.port}`;
  const targets = await httpGetJson(`${baseHttp}/json/list`);
  let pageTarget = Array.isArray(targets) ? targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) : null;
  if (!pageTarget) pageTarget = await httpGetJson(`${baseHttp}/json/new?about:blank`);
  const cdp = await connectStandardWebSocket(pageTarget.webSocketDebuggerUrl);

  const cleanup = async () => {
    cdp.close();
    try { proc.kill('SIGTERM'); } catch {}
    await new Promise((r) => setTimeout(r, 120));
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  };
  return { cdp, cleanup };
}

export async function createUnifiedSession(cwd, explicitCdpWs = null) {
  if (!explicitCdpWs) {
    let reqFromProject = null;
    try { reqFromProject = createRequire(path.join(cwd, 'package.json')); } catch { reqFromProject = createRequire(import.meta.url); }
    for (const modName of ['playwright', '@playwright/test', 'playwright-core']) {
      try {
        const pw = reqFromProject(modName);
        if (pw?.chromium) {
          const browser = await pw.chromium.launch({ headless: true });
          const page = await browser.newPage();
          return {
            driverName: 'playwright',
            async addInitScript(src) { await page.addInitScript(src); },
            async setViewport(width, height) { await page.setViewportSize({ width, height }); },
            async goto(url) { await page.goto(url, { waitUntil: 'networkidle' }).catch(() => page.goto(url)); },
            async evaluate(expr) { return await page.evaluate(expr); },
            async screenshot(filePath, fullPage) { return await page.screenshot({ path: filePath, fullPage }); },
            async setHtml(html) { await page.setContent(html); },
            async close() { await browser.close(); }
          };
        }
      } catch {}
    }
    try {
      const pup = reqFromProject('puppeteer');
      if (pup?.launch) {
        const browser = await pup.launch({ headless: 'new' });
        const page = await browser.newPage();
        return {
          driverName: 'puppeteer',
          async addInitScript(src) { await page.evaluateOnNewDocument(src); },
          async setViewport(width, height) { await page.setViewport({ width, height }); },
          async goto(url) { await page.goto(url, { waitUntil: 'networkidle2' }).catch(() => page.goto(url)); },
          async evaluate(expr) { return await page.evaluate(expr); },
          async screenshot(filePath, fullPage) { return await page.screenshot({ path: filePath, fullPage }); },
          async setHtml(html) { await page.setContent(html); },
          async close() { await browser.close(); }
        };
      }
    } catch {}
  }

  const nativeSession = await launchNativeChromeCdp(explicitCdpWs);
  if (!nativeSession) return null;
  const { cdp, cleanup } = nativeSession;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  return {
    driverName: 'native-chrome-cdp',
    async addInitScript(src) { await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: src }); },
    async setViewport(width, height) { await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); },
    async goto(url) { await cdp.send('Page.navigate', { url }); },
    async evaluate(expr) { const res = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return res?.result?.value; },
    async screenshot(filePath) { const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }); const buf = Buffer.from(shot.data, 'base64'); if (filePath) fs.writeFileSync(filePath, buf); return buf; },
    async setHtml(html) {
      const ft = await cdp.send('Page.getFrameTree');
      const frameId = ft?.frameTree?.frame?.id;
      if (frameId) await cdp.send('Page.setDocumentContent', { frameId, html });
      else await cdp.send('Page.navigate', { url: `data:text/html;charset=utf-8,${encodeURIComponent(html)}` });
    },
    async close() { await cleanup(); }
  };
}

function probePortHttp(port) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: '/', timeout: 260 }, (res) => {
      const ctype = String(res.headers?.['content-type'] || '');
      res.resume();
      const ok = res.statusCode && res.statusCode < 500 && (!ctype || /html|plain|octet/i.test(ctype) || res.statusCode === 301 || res.statusCode === 302);
      resolve(ok ? `http://localhost:${port}` : null);
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

export async function discoverLiveLocalUrl() {
  const baseSeeds = [5173, 3000, 8000, 8080, 4173, 4200, 4300, 8888, 9000];
  try {
    const profPath = path.resolve('.ux/env-profile.json');
    if (fs.existsSync(profPath)) {
      const bh = JSON.parse(fs.readFileSync(profPath, 'utf8'))?.browserHarness;
      const custom = Array.isArray(bh?.detectedPorts) ? bh.detectedPorts : (bh?.detectedPort ? [bh.detectedPort] : []);
      for (const p of [...custom].reverse()) {
        if (Number(p) >= 1024 && !baseSeeds.includes(Number(p))) baseSeeds.unshift(Number(p));
      }
    }
  } catch {}
  const candidatePorts = [];
  const seen = new Set();
  for (const base of baseSeeds) {
    for (const offset of [0, 1, 2, 3]) {
      const pt = Number(base) + offset;
      if (pt <= 65535 && !seen.has(pt)) { seen.add(pt); candidatePorts.push(pt); }
    }
  }
  for (let i = 0; i < candidatePorts.length; i += 8) {
    const batch = candidatePorts.slice(i, i + 8);
    const results = await Promise.all(batch.map((pt) => probePortHttp(pt)));
    const hit = results.find(Boolean);
    if (hit) return hit;
  }
  return null;
}

