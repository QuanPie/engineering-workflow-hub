import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { AppError } from "../lib/appError.js";
import type { CaseReportData, WeeklyReportData } from "./reportDataBuilder.js";

const execFileAsync = promisify(execFile);

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
];

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapePdfAscii(value: string): string {
  return value
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export interface PdfRenderQueue {
  enqueue: <T>(task: () => Promise<T>) => Promise<T>;
  getStats: () => { active: number; pending: number; maxConcurrent: number };
}

export function createPdfRenderQueue(maxConcurrent = 2, maxPending = 20): PdfRenderQueue {
  const limit = Math.max(1, Math.min(2, Math.floor(maxConcurrent)));
  let active = 0;
  const waiting: Array<() => void> = [];

  const pump = () => {
    while (active < limit && waiting.length > 0) {
      const next = waiting.shift();
      if (next) next();
    }
  };

  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        if (waiting.length >= maxPending) {
          reject(new AppError(503, "pdf_queue_full", "PDF 匯出佇列繁忙，請稍後再試"));
          return;
        }
        const run = () => {
          active += 1;
          Promise.resolve()
            .then(task)
            .then(resolve, reject)
            .finally(() => {
              active -= 1;
              pump();
            });
        };
        if (active < limit) run();
        else waiting.push(run);
      });
    },
    getStats: () => ({ active, pending: waiting.length, maxConcurrent: limit }),
  };
}

export const defaultPdfQueue = createPdfRenderQueue(
  Number(process.env.PDF_MAX_CONCURRENCY ?? 2),
);

function resolveBrowserBinary(): string | null {
  if (process.env.PDF_RENDERER_MODE === "builtin") return null;
  const custom = process.env.PDF_CHROME_PATH?.trim();
  if (custom && existsSync(custom)) return custom;
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function buildFallbackPdfBuffer(lines: string[]): Buffer {
  const contentOps = [
    "BT",
    "/F1 12 Tf",
    "48 790 Td",
    "16 TL",
    ...lines.slice(0, 42).map((line) => `(${escapePdfAscii(line)}) Tj T*`),
    "ET",
  ].join("\n");

  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    `5 0 obj << /Length ${Buffer.byteLength(contentOps, "utf8")} >> stream\n${contentOps}\nendstream endobj\n`,
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefPos = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

function baseStyles(): string {
  return `
    @page { size: A4; margin: 14mm 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Noto Sans TC", "PingFang TC", "Heiti TC", "Microsoft JhengHei", sans-serif;
      color: #121C2A;
      font-size: 11px;
      line-height: 1.5;
      margin: 0;
    }
    h1 { font-size: 18px; margin: 0 0 4px; color: #1E4F8A; }
    h2 { font-size: 13px; margin: 14px 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #1E4F8A; color: #121C2A; }
    .meta { color: #424750; font-size: 10px; margin-bottom: 10px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1E4F8A; padding-bottom: 8px; margin-bottom: 10px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; background: #E6EEFF; color: #1E4F8A; font-size: 10px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 10px; }
    th, td { border: 1px solid #C3C6D1; padding: 5px 6px; text-align: left; vertical-align: top; word-break: break-word; }
    th { background: #EFF4FF; font-weight: 700; color: #121C2A; width: 18%; }
    .list-table th { width: auto; }
    .photo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 6px; }
    .photo-card { border: 1px solid #C3C6D1; border-radius: 6px; padding: 6px; break-inside: avoid; }
    .photo-card img { width: 100%; max-height: 220px; object-fit: contain; background: #F8F9FF; border-radius: 4px; }
    .photo-cap { font-size: 9px; color: #424750; margin-top: 4px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 8px 0 12px; }
    .kpi { border: 1px solid #C3C6D1; border-radius: 6px; padding: 8px; background: #F8F9FF; }
    .kpi-label { font-size: 9px; color: #424750; }
    .kpi-val { font-size: 18px; font-weight: 700; color: #1E4F8A; }
    .sign-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0; border: 1px solid #121C2A; margin-top: 16px; break-inside: avoid; }
    .sign-cell { border-right: 1px solid #121C2A; padding: 6px 8px; min-height: 82px; display: flex; flex-direction: column; justify-content: space-between; }
    .sign-cell:last-child { border-right: none; }
    .sign-title { font-size: 10px; font-weight: 700; text-align: center; border-bottom: 1px solid #C3C6D1; padding-bottom: 4px; }
    .sign-date { font-size: 9px; color: #424750; text-align: left; }
    .pin-box { border: 1px solid #C3C6D1; border-radius: 6px; padding: 8px; background: #F8F9FF; display: flex; align-items: center; gap: 12px; break-inside: avoid; }
  `;
}

export function renderCaseReportHtml(data: CaseReportData): string {
  const modeLabel = data.mode === "closure" ? "結案報告" : "進度報告";
  const c = data.case_info;

  const basicSection = data.sections.basicInfo
    ? `<h2>基本資訊</h2>
      <table>
        <tr><th>案號</th><td>${escapeHtml(c.case_no)}</td><th>狀態</th><td>${escapeHtml(c.status_label)}</td></tr>
        <tr><th>工種</th><td>${escapeHtml(c.trade_id ?? "—")}</td><th>優先級</th><td>${escapeHtml(c.priority)}${c.is_emergency ? "（緊急）" : ""}</td></tr>
        <tr><th>負責工程師</th><td>${escapeHtml(c.responsible_engineer_id ?? "未指派")}</td><th>承攬商</th><td>${escapeHtml(c.contractor_user_id ?? c.contractor_party_id ?? "未指派")}</td></tr>
        <tr><th>提報時間</th><td>${escapeHtml(c.reported_at ?? "—")}</td><th>預計改善日</th><td>${escapeHtml(c.due_date ? String(c.due_date).slice(0, 10) : "—")}</td></tr>
        <tr><th>缺失描述</th><td colspan="3">${escapeHtml(c.description)}</td></tr>
        ${c.improvement_method ? `<tr><th>改善方式</th><td colspan="3">${escapeHtml(c.improvement_method)}</td></tr>` : ""}
      </table>`
    : "";

  const pinSection = data.sections.floorplanPin
    ? `<h2>平面圖位置標記</h2>
      <div class="pin-box">
        <svg width="72" height="52" viewBox="0 0 72 52" aria-hidden="true">
          <rect x="2" y="2" width="68" height="48" rx="4" fill="#EFF4FF" stroke="#1E4F8A" stroke-width="1.5"/>
          <line x1="2" y1="26" x2="70" y2="26" stroke="#C3C6D1" stroke-dasharray="3 2"/>
          <line x1="36" y1="2" x2="36" y2="50" stroke="#C3C6D1" stroke-dasharray="3 2"/>
          <circle cx="36" cy="24" r="6" fill="#BA1A1A"/>
          <circle cx="36" cy="24" r="2.2" fill="#FFFFFF"/>
        </svg>
        <div>
          <div><strong>主要區域：</strong>${escapeHtml(c.primary_location_name ?? "未綁定正式區域")}</div>
          <div><strong>位置說明：</strong>${escapeHtml(c.location_detail ?? "—")}</div>
        </div>
      </div>`
    : "";

  const photoSection = data.sections.watermarkedPhotos
    ? `<h2>現場照片（含電子小白板）</h2>
      ${
        data.photos.length > 0
          ? `<div class="photo-grid">${data.photos
              .map(
                (p) => `<div class="photo-card">
                  ${p.data_url ? `<img src="${p.data_url}" alt="${escapeHtml(p.phase)}" />` : `<div style="padding:24px;text-align:center;color:#424750;">（檔案無法讀取）</div>`}
                  <div class="photo-cap"><strong>${escapeHtml(p.phase)}</strong>${p.caption ? ` · ${escapeHtml(p.caption)}` : ""}${p.taken_at ? ` · ${escapeHtml(p.taken_at)}` : ""}</div>
                </div>`,
              )
              .join("")}</div>`
          : `<div class="meta">尚無可列印照片</div>`
      }`
    : "";

  const progressSection = data.sections.publicProgress
    ? `<h2>公開工作進度</h2>
      ${
        data.public_progress.length > 0
          ? `<table class="list-table"><thead><tr><th>時間</th><th>記錄人</th><th>內容</th></tr></thead><tbody>${data.public_progress
              .map(
                (u) => `<tr><td>${escapeHtml(String(u.created_at).slice(0, 16))}</td><td>${escapeHtml(u.entered_by ?? "—")}</td><td>${escapeHtml(u.body)}</td></tr>`,
              )
              .join("")}</tbody></table>`
          : `<div class="meta">尚無公開進度紀錄</div>`
      }`
    : "";

  const commentsSection = data.sections.publicComments
    ? `<h2>公開討論紀錄</h2>
      ${
        data.public_comments.length > 0
          ? `<table class="list-table"><thead><tr><th>時間</th><th>留言者</th><th>內容</th></tr></thead><tbody>${data.public_comments
              .map(
                (cm) => `<tr><td>${escapeHtml(String(cm.created_at).slice(0, 16))}</td><td>${escapeHtml(cm.author_display_name)}</td><td>${escapeHtml(cm.body)}</td></tr>`,
              )
              .join("")}</tbody></table>`
          : `<div class="meta">尚無公開討論紀錄</div>`
      }`
    : "";

  const auditSection =
    data.sections.auditLogs && data.audit_logs.length > 0
      ? `<h2>稽核紀錄</h2>
        <table class="list-table"><thead><tr><th>時間</th><th>操作者</th><th>動作</th><th>變更內容</th></tr></thead><tbody>${data.audit_logs
          .map(
            (a) =>
              `<tr><td>${escapeHtml(String(a.occurred_at).slice(0, 16))}</td><td>${escapeHtml(a.actor_id)}</td><td>${escapeHtml(a.action)}</td><td>${escapeHtml(a.old_value ?? "—")} → ${escapeHtml(a.new_value ?? "—")}</td></tr>`,
          )
          .join("")}</tbody></table>`
      : "";

  const signOffSection =
    data.mode === "closure"
      ? `<h2>結案簽核欄</h2>
        <div class="sign-grid">${data.sign_off_roles
          .map(
            (role) => `<div class="sign-cell">
              <div class="sign-title">${escapeHtml(role)}</div>
              <div class="sign-date">簽名：＿＿＿＿<br/>日期：＿＿/＿＿</div>
            </div>`,
          )
          .join("")}</div>`
      : "";

  return `<!doctype html>
<html lang="zh-Hant">
<head><meta charset="utf-8" /><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(data.project_name)} — ${escapeHtml(modeLabel)}</h1>
      <div class="meta">案號：${escapeHtml(c.case_no)} ｜ 產出時間：${escapeHtml(data.generated_at)}</div>
    </div>
    <span class="badge">${escapeHtml(c.status_label)}</span>
  </div>
  ${basicSection}
  ${pinSection}
  ${photoSection}
  ${progressSection}
  ${commentsSection}
  ${auditSection}
  ${signOffSection}
</body>
</html>`;
}

export function renderWeeklyReportHtml(data: WeeklyReportData): string {
  return `<!doctype html>
<html lang="zh-Hant">
<head><meta charset="utf-8" /><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(data.project_name)} — ${escapeHtml(data.title)}</h1>
      <div class="meta">基準日期：${escapeHtml(data.today)} ｜ 產出時間：${escapeHtml(data.generated_at)}</div>
    </div>
    <span class="badge">共 ${data.summary.total} 筆</span>
  </div>
  <div class="kpi-grid">
    <div class="kpi"><div class="kpi-label">總案件數</div><div class="kpi-val">${data.summary.total}</div></div>
    <div class="kpi"><div class="kpi-label">緊急案件</div><div class="kpi-val">${data.summary.emergency_count}</div></div>
    <div class="kpi"><div class="kpi-label">逾期案件</div><div class="kpi-val">${data.summary.overdue_count}</div></div>
    <div class="kpi"><div class="kpi-label">卡關案件</div><div class="kpi-val">${data.summary.blocked_count}</div></div>
  </div>
  <h2>案件明細彙整</h2>
  <table class="list-table">
    <thead>
      <tr>
        <th>案號</th>
        <th>區域</th>
        <th>狀態</th>
        <th>缺失描述</th>
        <th>負責人</th>
        <th>預計日</th>
        <th>最新公開進度</th>
      </tr>
    </thead>
    <tbody>
      ${data.cases
        .map(
          (row) => `<tr>
            <td>${escapeHtml(row.case_no)}${row.is_emergency ? " [急]" : ""}</td>
            <td>${escapeHtml(row.location_label)}</td>
            <td>${escapeHtml(row.status_label)}${row.active_blocker_count > 0 ? " (卡關)" : ""}</td>
            <td>${escapeHtml(row.description)}</td>
            <td>${escapeHtml(row.responsible_engineer_id ?? row.contractor_user_id ?? "—")}</td>
            <td>${escapeHtml(row.due_date ?? "—")}${row.is_overdue ? " (逾期)" : ""}</td>
            <td>${escapeHtml(row.latest_public_update ?? "—")}</td>
          </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</body>
</html>`;
}

async function renderHtmlWithBrowser(html: string, fallbackLines: string[]): Promise<Buffer> {
  const browserBin = resolveBrowserBinary();
  if (!browserBin) {
    return buildFallbackPdfBuffer(fallbackLines);
  }
  const jobId = randomUUID();
  const tmpHtmlPath = join(tmpdir(), `eng-report-${jobId}.html`);
  const tmpPdfPath = join(tmpdir(), `eng-report-${jobId}.pdf`);
  try {
    writeFileSync(tmpHtmlPath, html, "utf8");
    await execFileAsync(
      browserBin,
      [
        "--headless",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-extensions",
        "--disable-background-networking",
        "--no-pdf-header-footer",
        `--print-to-pdf=${tmpPdfPath}`,
        `file://${tmpHtmlPath}`,
      ],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const pdfBuf = readFileSync(tmpPdfPath);
    if (pdfBuf.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new AppError(500, "pdf_render_failed", "PDF 產出內容無效");
    }
    return pdfBuf;
  } finally {
    try {
      if (existsSync(tmpHtmlPath)) unlinkSync(tmpHtmlPath);
    } catch {
      /* noop */
    }
    try {
      if (existsSync(tmpPdfPath)) unlinkSync(tmpPdfPath);
    } catch {
      /* noop */
    }
  }
}

export function renderCaseReportPdf(data: CaseReportData): Promise<Buffer> {
  const html = renderCaseReportHtml(data);
  const fallbackLines = [
    `Case Report (${data.mode}) - ${data.case_info.case_no}`,
    `Status: ${data.case_info.status}`,
    `Generated: ${data.generated_at}`,
    `Description: ${data.case_info.description}`,
    ...(data.mode === "closure" ? [`Sign-off: Engineer | Contractor | Manager | Client`] : []),
  ];
  return defaultPdfQueue.enqueue(() => renderHtmlWithBrowser(html, fallbackLines));
}

export function renderWeeklyReportPdf(data: WeeklyReportData): Promise<Buffer> {
  const html = renderWeeklyReportHtml(data);
  const fallbackLines = [
    `Weekly Summary Report (${data.today})`,
    `Total: ${data.summary.total}  Overdue: ${data.summary.overdue_count}  Blocked: ${data.summary.blocked_count}`,
    ...data.cases.slice(0, 30).map((r) => `${r.case_no} | ${r.status} | ${r.due_date ?? "-"}`),
  ];
  return defaultPdfQueue.enqueue(() => renderHtmlWithBrowser(html, fallbackLines));
}
