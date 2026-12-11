import { useState } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { StitchSelect } from "./StitchSelect";

interface FeedbackItem {
  id: string;
  type: string;
  page: string;
  title: string;
  description: string;
  screenshotName?: string;
  status: "待處理" | "已修復";
  createdAt: string;
  actor: string;
}

const STORAGE_KEY = "eng_feedback_items";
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

export function FeedbackModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const actor = localStorage.getItem("eng_actor") ?? "user";
  const [reportType, setReportType] = useState("系統問題");
  const [affectedPage, setAffectedPage] = useState("工程主管首頁");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [items, setItems] = useState<FeedbackItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as FeedbackItem[]) : [];
    } catch {
      return [];
    }
  });

  useEscapeKey(open, onClose);
  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    const nextItem: FeedbackItem = {
      id: `FB-${String(Date.now()).slice(-5)}`,
      type: reportType,
      page: affectedPage,
      title: title.trim(),
      description: description.trim(),
      screenshotName: screenshot?.name,
      status: "待處理",
      createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      actor,
    };
    const next = [nextItem, ...items];
    setItems(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setTitle("");
    setDescription("");
    setScreenshot(null);
    setMsg(`已送出回饋（${nextItem.id}），感謝您的回報！`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div>
          <h2 className="text-lg font-bold text-ink">意見回饋與系統問題回報</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            遇到操作問題、介面異常或有功能優化建議，歡迎隨時回報給開發團隊
          </p>
        </div>

        {msg && (
          <div className="bg-success-bg/80 text-success rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-center justify-between">
            <span>{msg}</span>
            <button type="button" onClick={() => setMsg(null)} className="underline">
              關閉
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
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
              placeholder="簡述問題或建議..."
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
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
              className="w-full border border-border rounded-lg p-3 bg-surface text-ink text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">螢幕截圖（選填）</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
              className="w-full text-xs text-ink-muted"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
            >
              關閉
            </button>
            <button
              type="submit"
              disabled={!title.trim() || !description.trim()}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-40"
            >
              送出回報
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
