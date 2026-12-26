// Injected in-page DOM, contrast, hydration, form-smoke & LongTask probe scripts

export const VIEWPORT_SEQUENCE = [{ label: 'desktop-1440x900', width: 1440, height: 900 }, { label: 'half-width-768x800', width: 768, height: 800 }, { label: 'half-height-1280x560', width: 1280, height: 560 }];


export const INJECT_PERF_OBSERVER = `
(() => {
  window.__uxPerf = { longTaskCount: 0, maxLongTaskMs: 0, totalBlockingMs: 0, worstFrameGapMs: 0 };
  window.__uxErrors = [];
  window.__uxPendingNet = 0;
  window.__uxLastNetDoneAt = performance.now();
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.initiatorType === 'fetch' || entry.initiatorType === 'xmlhttprequest') {
            window.__uxLastNetDoneAt = performance.now();
          }
        }
      }).observe({ type: 'resource', buffered: true });
    } catch (e) {}
  }
  window.addEventListener('error', (e) => { if (window.__uxErrors.length < 6) window.__uxErrors.push(String(e?.message || 'window.error').slice(0, 120)); });
  window.addEventListener('unhandledrejection', (e) => { if (window.__uxErrors.length < 6) window.__uxErrors.push(String(e?.reason?.message || e?.reason || 'unhandledrejection').slice(0, 120)); });
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__uxPerf.longTaskCount += 1;
          if (entry.duration > window.__uxPerf.maxLongTaskMs) window.__uxPerf.maxLongTaskMs = Math.round(entry.duration * 10) / 10;
          window.__uxPerf.totalBlockingMs += Math.max(0, entry.duration - 50);
        }
      }).observe({ entryTypes: ['longtask'] });
    } catch (e) {}
  }
  let lastFrame = performance.now();
  const tick = (now) => {
    const gap = now - lastFrame;
    if (gap > window.__uxPerf.worstFrameGapMs) window.__uxPerf.worstFrameGapMs = Math.round(gap * 10) / 10;
    lastFrame = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
`;


export const WAIT_FOR_HYDRATION_SCRIPT = `
(async (waitSelector, maxWaitMs, settleMs) => {
  const t0 = performance.now(), deadline = t0 + maxWaitMs;
  const evalState = () => {
    const ready = document.readyState === 'complete';
    const pendingNet = window.__uxPendingNet || 0;
    const netQuiet = pendingNet === 0 && (performance.now() - (window.__uxLastNetDoneAt || 0)) >= 180;
    const busyEl = document.querySelector('.ant-spin-spinning, [aria-busy="true"], [data-loading="true"], [role="progressbar"], .ant-skeleton, [class*="skeleton" i]');
    const selOk = !waitSelector || Boolean(document.querySelector(waitSelector));
    const root = document.querySelector('main, [role="main"], #root, #app') || document.body;
    const textLen = ((root && root.innerText) || '').trim().length;
    const ctrlCount = root ? root.querySelectorAll('button, a[href], input, select, textarea, img, video, canvas, table, article, [role="button"], [role="tab"]').length : 0;
    const meaningful = textLen >= 4 || ctrlCount >= 1;
    return { ready, pendingNet, netQuiet, hasBusyIndicator: Boolean(busyEl), waitSelectorMatched: selOk, meaningfulContentRendered: meaningful };
  };
  let st = evalState();
  while (performance.now() < deadline) {
    if (st.ready && st.netQuiet && !st.hasBusyIndicator && st.waitSelectorMatched && st.meaningfulContentRendered) break;
    await new Promise((r) => setTimeout(r, 90));
    st = evalState();
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (settleMs > 0) await new Promise((r) => setTimeout(r, settleMs));
  st = evalState();
  const timedOut = !st.ready || st.pendingNet > 0 || st.hasBusyIndicator || !st.waitSelectorMatched || !st.meaningfulContentRendered;
  return { timedOut, elapsedMs: Math.round(performance.now() - t0), ...(timedOut ? { warning: 'HYDRATION_TIMEOUT' } : {}), ...st };
})
`;


export const MEASURE_DOM_SCRIPT = `
((cardSelector) => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const horizontalOverflowPx = Math.max(0, document.documentElement.scrollWidth - vw);
  const siblingOverlaps = [];
  for (const parent of document.querySelectorAll('main, section, ul, ol, [role="list"], [role="grid"], div')) {
    if (siblingOverlaps.length >= 8) break;
    const style = window.getComputedStyle(parent);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const children = Array.from(parent.children).filter((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || cs.position === 'absolute' || cs.position === 'fixed' || cs.position === 'sticky') return false;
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
    if (r.width > 0 && r.height > 0 && (r.bottom > vh + 4 || r.top < -4)) clippedModals.push({ tag: m.tagName.toLowerCase(), top: Math.round(r.top), bottom: Math.round(r.bottom), viewportH: vh });
  }
  let cardAnatomy = null;
  if (cardSelector) {
    const card = document.querySelector(cardSelector);
    if (card) {
      const crd = card.getBoundingClientRect();
      const img = card.querySelector('img, video');
      const ir = img ? img.getBoundingClientRect() : null;
      cardAnatomy = { cardSize: [Math.round(crd.width), Math.round(crd.height)], mediaAspectRatio: ir && ir.height > 0 ? Math.round((ir.width / ir.height) * 100) / 100 : null, buttonCount: card.querySelectorAll('button, [role="button"]').length };
    }
  }
  const parseRgba = (s) => {
    const m = String(s || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1] : [0, 0, 0, 0];
  };
  const blend = (fg, bg) => { const a = fg[3]; return [Math.round(fg[0] * a + bg[0] * (1 - a)), Math.round(fg[1] * a + bg[1] * (1 - a)), Math.round(fg[2] * a + bg[2] * (1 - a))]; };
  const lum = (rgb) => { const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
  const lStar = (rgb) => { const y = lum(rgb); return y <= 0.008856 ? 903.3 * y : 116 * Math.pow(y, 1 / 3) - 16; };
  const cr = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const rootSchemeDark = String(window.getComputedStyle(document.documentElement).colorScheme || '').includes('dark');
  const defaultCanvasBg = rootSchemeDark ? [15, 23, 42] : [255, 255, 255];
  const resolveEffectiveBg = (startEl) => {
    let anc = startEl, layers = [];
    while (anc) {
      const aCs = window.getComputedStyle(anc);
      if ((aCs.position === 'absolute' || aCs.position === 'fixed') && anc.parentElement?.querySelector('img, video')) return null;
      const pRgba = parseRgba(aCs.backgroundColor);
      if (pRgba[3] > 0.02) { layers.push(pRgba); if (pRgba[3] >= 0.92) break; }
      anc = anc.parentElement;
    }
    let bg = defaultCanvasBg;
    for (let k = layers.length - 1; k >= 0; k--) bg = blend(layers[k], bg);
    return bg;
  };
  const camouflagedControls = [];
  for (const btn of Array.from(document.querySelectorAll('button, [role="button"], input:not([type="hidden"]), select, textarea')).slice(0, 60)) {
    if (camouflagedControls.length >= 8 || btn.disabled) continue;
    const cs = window.getComputedStyle(btn);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || cs.position === 'absolute' || cs.position === 'fixed') continue;
    const fg = parseRgba(cs.backgroundColor);
    const isInput = /^(?:INPUT|SELECT|TEXTAREA)$/.test(btn.tagName);
    if ((fg[3] === 0 && !isInput) || btn.querySelector('img, video')) continue;
    const parentBg = resolveEffectiveBg(btn.parentElement);
    if (!parentBg) continue;
    const fillRgb = fg[3] > 0 ? blend(fg, parentBg) : parentBg;
    const fillC = cr(fillRgb, parentBg), dL = lStar(fillRgb) - lStar(parentBg);
    const bWidth = parseFloat(cs.borderTopWidth || cs.borderBottomWidth || '0');
    const bColor = parseFloat(cs.borderTopWidth || '0') > 0 ? cs.borderTopColor : cs.borderBottomColor;
    const bC = bWidth > 0 ? cr(blend(parseRgba(bColor), parentBg), parentBg) : 1.0;
    const darkBg = lum(parentBg) <= 0.08;
    const isNeutralRgb = Math.max(fg[0], fg[1], fg[2]) - Math.min(fg[0], fg[1], fg[2]) <= 28;
    const hasBottomTabBorder = parseFloat(cs.borderBottomWidth || '0') >= 2 && parseFloat(cs.borderTopWidth || '0') === 0 && bC >= 2.2;
    const darkPass = hasBottomTabBorder || (fillC >= 1.55 && Math.abs(dL) >= 14) || (isNeutralRgb && fg[3] >= 0.88 && dL >= 8.0 && bC >= 2.1) || (fg[0] >= 245 && fg[1] >= 245 && fg[2] >= 245 && fg[3] >= 0.15);
    const lightFail = isInput ? (bC < 2.20 && fillC < 1.25) : (!hasBottomTabBorder && (fillC < 1.20 || Math.abs(dL) < 7.5) && bC < 1.45);
    if (darkBg ? !darkPass : lightFail) {
      camouflagedControls.push({ tag: btn.tagName.toLowerCase(), text: (btn.innerText || btn.getAttribute('placeholder') || '').trim().slice(0, 24), polarity: darkBg ? 'dark' : 'light', fillContrast: Math.round(fillC * 100) / 100, deltaLStar: Math.round(dL * 10) / 10, borderContrast: Math.round(bC * 100) / 100 });
    }
  }
  const lowContrastTexts = [];
  for (const el of Array.from(document.querySelectorAll('p, span, label, a, button, th, td, li, h1, h2, h3, h4')).slice(0, 80)) {
    if (lowContrastTexts.length >= 8 || el.disabled || el.getAttribute('aria-hidden') === 'true') continue;
    const directTxt = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (!directTxt) continue;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
    const surfaceBg = resolveEffectiveBg(el);
    if (!surfaceBg) continue;
    const fgRgb = blend(parseRgba(cs.color), surfaceBg);
    const ratio = cr(fgRgb, surfaceBg);
    const fSize = parseFloat(cs.fontSize || '14'), fWeight = parseInt(cs.fontWeight || '400', 10) || 400;
    const minR = (fSize >= 24 || (fSize >= 18.66 && fWeight >= 600)) ? 3.0 : 4.5;
    if (ratio < minR) lowContrastTexts.push({ tag: el.tagName.toLowerCase(), text: directTxt.slice(0, 24), contrast: Math.round(ratio * 100) / 100, required: minR });
  }
  const perf = window.__uxPerf || { longTaskCount: 0, maxLongTaskMs: 0, totalBlockingMs: 0, worstFrameGapMs: 0 };
  const runtimeErrors = Array.isArray(window.__uxErrors) ? window.__uxErrors : [];
  return {
    viewport: [vw, vh], horizontalOverflowPx,
    siblingOverlapCount: siblingOverlaps.length, siblingOverlaps,
    clippedModalCount: clippedModals.length, clippedModals,
    camouflagedControlCount: camouflagedControls.length, camouflagedControls,
    lowContrastTextCount: lowContrastTexts.length, ...(lowContrastTexts.length > 0 ? { lowContrastTexts } : {}),
    runtimeErrorCount: runtimeErrors.length, ...(runtimeErrors.length > 0 ? { runtimeErrors } : {}), cardAnatomy,
    jankMetrics: { longTaskCount: perf.longTaskCount, maxLongTaskMs: perf.maxLongTaskMs, totalBlockingMs: Math.round(perf.totalBlockingMs * 10) / 10, worstFrameGapMs: perf.worstFrameGapMs }
  };
})
`;


export function sanitizeSlug(str) {
  return String(str || '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'root';
}
