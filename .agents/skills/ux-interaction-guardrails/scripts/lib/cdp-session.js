import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';

function findLocalChromeBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const platformPaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const p of platformPaths) {
    if (fs.existsSync(p)) return p;
  }
  for (const cmd of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'msedge']) {
    try {
      const resolved = execSync(`command -v ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 1500 }).trim();
      if (resolved) return resolved;
    } catch {}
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

function createMinimalWsClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const key = crypto.randomBytes(16).toString('base64');
    const req = http.request({
      hostname: u.hostname,
      port: Number(u.port) || 80,
      path: u.pathname + u.search,
      method: 'GET',
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13' }
    });

    req.on('error', reject);
    req.on('upgrade', (_res, socket, head) => {
      socket.setNoDelay(true);
      let recvBuf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let nextId = 1;
      const pending = new Map();
      let fragBuffers = [];

      function encodeTextFrame(str) {
        const payload = Buffer.from(str, 'utf8');
        const len = payload.length;
        const headerLen = len < 126 ? 2 : (len < 65536 ? 4 : 10);
        const frame = Buffer.alloc(headerLen + 4 + len);
        frame[0] = 0x81;
        let offset = 2;
        if (len < 126) {
          frame[1] = 0x80 | len;
        } else if (len < 65536) {
          frame[1] = 0x80 | 126;
          frame.writeUInt16BE(len, 2);
          offset = 4;
        } else {
          frame[1] = 0x80 | 127;
          frame.writeBigUInt64BE(BigInt(len), 2);
          offset = 10;
        }
        const mask = crypto.randomBytes(4);
        mask.copy(frame, offset);
        offset += 4;
        for (let i = 0; i < len; i++) frame[offset + i] = payload[i] ^ mask[i & 3];
        return frame;
      }

      function processFrames() {
        while (recvBuf.length >= 2) {
          const fin = (recvBuf[0] & 0x80) !== 0;
          const opcode = recvBuf[0] & 0x0f;
          const masked = (recvBuf[1] & 0x80) !== 0;
          let payloadLen = recvBuf[1] & 0x7f;
          let offset = 2;
          if (payloadLen === 126) {
            if (recvBuf.length < 4) return;
            payloadLen = recvBuf.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (recvBuf.length < 10) return;
            payloadLen = Number(recvBuf.readBigUInt64BE(2));
            offset = 10;
          }
          const maskLen = masked ? 4 : 0;
          if (recvBuf.length < offset + maskLen + payloadLen) return;

          let data = recvBuf.subarray(offset + maskLen, offset + maskLen + payloadLen);
          if (masked) {
            const mask = recvBuf.subarray(offset, offset + 4);
            const unmasked = Buffer.alloc(payloadLen);
            for (let i = 0; i < payloadLen; i++) unmasked[i] = data[i] ^ mask[i & 3];
            data = unmasked;
          }
          recvBuf = recvBuf.subarray(offset + maskLen + payloadLen);

          if (opcode === 0x08) { socket.end(); return; }
          if (opcode === 0x09) { socket.write(Buffer.from([0x8a, 0x80, 0, 0, 0, 0])); continue; }
          if (opcode === 0x01 || opcode === 0x00) {
            fragBuffers.push(Buffer.from(data));
            if (fin) {
              const fullStr = Buffer.concat(fragBuffers).toString('utf8');
              fragBuffers = [];
              try {
                const msg = JSON.parse(fullStr);
                if (msg.id && pending.has(msg.id)) {
                  const { resFn, rejFn } = pending.get(msg.id);
                  pending.delete(msg.id);
                  if (msg.error) rejFn(new Error(msg.error.message || JSON.stringify(msg.error)));
                  else resFn(msg.result);
                }
              } catch {}
            }
          }
        }
      }

      socket.on('data', (chunk) => { recvBuf = Buffer.concat([recvBuf, chunk]); processFrames(); });
      socket.on('close', () => { for (const { rejFn } of pending.values()) rejFn(new Error('CDP socket closed')); pending.clear(); });
      processFrames();

      resolve({
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((resFn, rejFn) => {
            pending.set(id, { resFn, rejFn });
            socket.write(encodeTextFrame(JSON.stringify({ id, method, params })));
          });
        },
        close() { try { socket.destroy(); } catch {} }
      });
    });
    req.end();
  });
}

async function launchNativeChromeCdp(explicitWsUrl = null) {
  if (explicitWsUrl) {
    const cdp = await createMinimalWsClient(explicitWsUrl);
    return { cdp, cleanup: async () => cdp.close() };
  }
  const chromeBin = findLocalChromeBinary();
  if (!chromeBin) return null;

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ux_cdp_profile_'));
  const proc = spawn(chromeBin, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--disable-extensions', '--disable-background-networking', '--no-sandbox', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const browserWs = await new Promise((resolve, reject) => {
    let stderrAcc = '';
    const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools ws://')), 10000);
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      stderrAcc += chunk;
      const m = stderrAcc.match(/DevTools listening on (ws:\/\/[^\s\r\n]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome exited prematurely (${code}): ${stderrAcc.slice(0, 240)}`)); });
  });

  const u = new URL(browserWs);
  const baseHttp = `http://${u.hostname}:${u.port}`;
  const targets = await httpGetJson(`${baseHttp}/json/list`);
  let pageTarget = Array.isArray(targets) ? targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) : null;
  if (!pageTarget) pageTarget = await httpGetJson(`${baseHttp}/json/new?about:blank`);
  const cdp = await createMinimalWsClient(pageTarget.webSocketDebuggerUrl);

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
