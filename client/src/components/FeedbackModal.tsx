import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { createFeedback, listMyFeedbacks } from "../api";
import type { FeedbackItem } from "../types";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

const REPORT_TYPES = ["系統問題", "功能建議", "介面錯誤"];
const AFFECTED_PAGES = [
  "工程主管首頁",
  "Case 清單",
  "Case 詳情",
  "工程師首頁",
  "我的任務",
  "快速回報",
  "平面圖總覽",
  "系統與區域設定",
  "第三方受限入口",
  "其他頁面",
];

function inferPageLabel(pathname: string): string {
  if (pathname === "/") return "工程主管首頁";
  if (pathname === "/cases") return "Case 清單";
  if (pathname.startsWith("/cases/")) return "Case 詳情";
  if (pathname === "/engineer") return "工程師首頁";
  if (pathname === "/tasks") return "我的任務";
  if (pathname === "/report") return "快速回報";
  if (pathname === "/map") return "平面圖總覽";
  if (pathname.startsWith("/admin")) return "系統與區域設定";
  if (pathname.startsWith("/portal") || pathname.startsWith("/third-party")) return "第三方受限入口";
  return "其他頁面";
}

function formatTime(iso: string): string {
  return iso ? iso.slice(0, 16).replace("T", " ") : "—";
}

export function FeedbackModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const loc = useLocation();
  const [tab, setTab] = useState<"submit" | "history">("submit");
  const [reportType, setReportType] = useState("系統問題");
  const [affectedPage, setAffectedPage] = useState(() => inferPageLabel(loc.pathname));
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAffectedPage(inferPageLabel(loc.pathname));
    setMsg(null);
    setErr(null);
  }, [open, loc.pathname]);

  useEffect(() => {
    if (!open || tab !== "history") return;
    setLoadingHistory(true);
    setErr(null);
    listMyFeedbacks()
      .then((res) => setItems(res.data ?? []))
      .catch((e) => setErr(e instanceof Error ? e.message : "載入失敗"))
      .finally(() => setLoadingHistory(false));
  }, [open, tab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || submitting) return;
    setSubmitting(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await createFeedback({
        report_type: reportType,
        affected_page: affectedPage,
        title: title.trim(),
        description: description.trim(),
        screenshot_name: screenshot?.name ?? null,
      });
      setItems((prev) => [res.data, ...prev]);
      setTitle("");
      setDescription("");
      setScreenshot(null);
      setMsg(`已送出回報（${res.data.id}），感謝您的回饋！`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "送出失敗，請稍後再試");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={Boolean(title.trim() || description.trim() || screenshot) && !submitting}
      ariaLabel="意見回饋與系統問題回報"
      panelClassName="w-full max-w-lg bg-surface border border-border/80 rounded-3xl p-5 sm:p-6 apple-shadow-float space-y-4 max-h-[85dvh] flex flex-col overflow-hidden"
    >
      {({ requestClose }) => (
        <>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-ink">意見回饋與系統問題回報</h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="關閉"
            className="min-w-9 min-h-9 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-surface-muted border border-border/60 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("submit")}
            className={`flex-1 py-1.5 rounded-xl transition-[background-color,color,transform] duration-150 apple-ease ${
              tab === "submit" ? "bg-surface text-ink apple-shadow-card" : "text-ink-muted hover:text-ink"
            }`}
          >
            送出回報
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`flex-1 py-1.5 rounded-xl transition-[background-color,color,transform] duration-150 apple-ease ${
              tab === "history" ? "bg-surface text-ink apple-shadow-card" : "text-ink-muted hover:text-ink"
            }`}
          >
            我的紀錄
          </button>
        </div>

        {msg && (
          <div className="bg-success-bg border border-success/30 text-success rounded-2xl px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2">
            <span>{msg}</span>
            <button type="button" onClick={() => setMsg(null)} className="underline shrink-0 hover:opacity-75 transition-opacity">
              關閉
            </button>
          </div>
        )}
        {err && (
          <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2">
            <span>{err}</span>
            <button type="button" onClick={() => setErr(null)} className="underline shrink-0 hover:opacity-75 transition-opacity">
              關閉
            </button>
          </div>
        )}

        <div className="overflow-y-auto flex-1 pr-0.5">
          {tab === "submit" ? (
            <form id="feedback-submit-form" onSubmit={handleSubmit} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    回報類型 <span className="text-danger">*</span>
                  </label>
                  <StitchSelect
                    ariaLabel="回報類型"
                    value={reportType}
                    onChange={setReportType}
                    options={REPORT_TYPES.map((t) => ({ value: t, label: t }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    影響頁面 <span className="text-danger">*</span>
                  </label>
                  <StitchSelect
                    ariaLabel="影響頁面"
                    value={affectedPage}
                    onChange={setAffectedPage}
                    options={AFFECTED_PAGES.map((p) => ({ value: p, label: p }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  標題 <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="簡述問題或建議（例如：手機版篩選選單文字未置中）"
                  className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  詳細說明 <span className="text-danger">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="請描述發生步驟、預期行為或改善建議..."
                  className="w-full resize-y border border-border rounded-xl p-3 bg-surface text-ink text-base md:text-sm focus:outline-none focus:border-primary field-sizing-content min-h-[5.5rem]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">畫面截圖（選填）</label>
                <label className="flex items-center justify-center gap-2 border border-dashed border-border rounded-2xl p-3.5 bg-canvas/50 hover:bg-surface-muted/50 cursor-pointer transition-colors text-xs text-ink-muted">
                  <span className="material-symbols-outlined text-[20px] text-primary">add_photo_alternate</span>
                  <span className="truncate">
                    {screenshot ? `已選擇：${screenshot.name}` : "點擊選擇或拖曳上傳問題截圖（暫僅記錄檔名）"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

            </form>
          ) : loadingHistory ? (
            <div className="py-10 text-center text-xs text-ink-muted">載入紀錄中...</div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">尚無回報紀錄</div>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {items.map((item) => (
                <li key={item.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-mono-num font-semibold text-primary">{item.id}</span>
                      <span className="px-1.5 py-0.5 rounded-xl bg-surface-muted text-ink-muted">
                        {item.report_type}
                      </span>
                      <span className="text-ink-muted">· {item.affected_page}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        item.status === "completed" || item.status === "resolved"
                          ? "bg-success-bg text-success"
                          : "bg-warning-bg text-warning"
                      }`}
                    >
                      {item.status === "completed" ? "處理完成" : item.status === "resolved" ? "已修復" : "待處理"}
                    </span>
                  </div>
                  <div className="font-semibold text-ink">{item.title}</div>
                  <div className="text-xs text-ink-muted whitespace-pre-wrap">{item.description}</div>
                  {item.admin_note && (
                    <div className="text-xs bg-primary-light/60 text-primary rounded-xl px-2.5 py-1.5 mt-1">
                      管理員回覆：{item.admin_note}
                    </div>
                  )}
                  <div className="text-xs font-mono-num text-ink-muted">
                    {formatTime(item.created_at)}
                    {item.screenshot_name ? ` · 附件：${item.screenshot_name}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="shrink-0 pt-2 border-t border-border/60 flex justify-end gap-2">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            關閉
          </button>
          {tab === "submit" && (
            <button
              type="submit"
              form="feedback-submit-form"
              disabled={!title.trim() || !description.trim() || submitting}
              className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-40 flex items-center gap-1.5 transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]"
            >
              <span className="material-symbols-outlined text-[16px]">send</span>
              <span>{submitting ? "送出中..." : "送出回報"}</span>
            </button>
          )}
        </div>
        </>
      )}
    </Dialog>
  );
}
