import { useState } from "react";
import { StitchSelect } from "../components/StitchSelect";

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
  "PM 首頁",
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

export default function Feedback() {
  const actor = localStorage.getItem("eng_actor") ?? "user";
  const [reportType, setReportType] = useState("系統問題");
  const [affectedPage, setAffectedPage] = useState("PM 首頁");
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
    <div className="max-w-2xl mx-auto space-y-6 pb-24">
      <div>
        <h1 className="text-[22px] leading-[30px] font-bold text-ink">意見回饋與系統問題回報</h1>
        <p className="text-xs text-ink-muted mt-0.5">
          遇到操作問題、介面異常或有功能優化建議，歡迎隨時回報給開發團隊
        </p>
      </div>

      {msg && (
        <div className="bg-success-bg border border-success/30 text-success rounded-xl px-4 py-3 text-sm flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="text-xs underline">
            關閉
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-border rounded-xl p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1.5">
              回報類型 <span className="text-danger">*</span>
            </label>
            <StitchSelect
              ariaLabel="回報類型"
              value={reportType}
              onChange={setReportType}
              buttonClassName="h-12 px-3 text-sm"
              options={REPORT_TYPES.map((t) => ({ value: t, label: t }))}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1.5">
              影響頁面 <span className="text-danger">*</span>
            </label>
            <StitchSelect
              ariaLabel="影響頁面"
              value={affectedPage}
              onChange={setAffectedPage}
              buttonClassName="h-12 px-3 text-sm"
              options={AFFECTED_PAGES.map((p) => ({ value: p, label: p }))}
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-ink mb-1.5">
            標題 <span className="text-danger">*</span>
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="請簡短描述問題或建議（例如：手機版篩選選單文字未置中）"
            className="w-full h-12 px-3.5 rounded-lg border border-border bg-surface text-sm text-ink focus:outline-none focus:border-primary"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-ink mb-1.5">
            詳細說明 <span className="text-danger">*</span>
          </label>
          <textarea
            required
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="請說明操作步驟、預期結果與實際狀況..."
            className="w-full p-3.5 rounded-lg border border-border bg-surface text-sm text-ink focus:outline-none focus:border-primary"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-ink mb-1.5">畫面截圖（選填）</label>
          <label className="flex items-center justify-center gap-2 border border-dashed border-border rounded-xl p-4 bg-canvas/50 hover:bg-surface-muted/50 cursor-pointer transition-colors text-xs text-ink-muted">
            <span className="material-symbols-outlined text-[20px] text-primary">add_photo_alternate</span>
            <span>{screenshot ? `已選擇：${screenshot.name}` : "點擊選擇或拖曳上傳問題截圖"}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            className="h-12 px-6 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors flex items-center gap-2 shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]">send</span>
            <span>送出回饋</span>
          </button>
        </div>
      </form>

      {/* 我的回報紀錄 */}
      <section className="bg-surface border border-border rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">我的回報紀錄</h2>
          <span className="text-xs font-mono-num text-ink-muted">共 {items.length} 筆</span>
        </div>
        {items.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-muted">尚無回報紀錄</div>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {items.map((item) => (
              <li key={item.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-xs font-semibold text-primary">{item.id}</span>
                    <span className="px-2 py-0.5 rounded bg-surface-muted text-ink-muted text-xs">
                      {item.type}
                    </span>
                    <span className="text-xs text-ink-muted">· {item.page}</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      item.status === "已修復"
                        ? "bg-success-bg text-success"
                        : "bg-warning-bg text-warning"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <div className="font-semibold text-ink">{item.title}</div>
                <div className="text-xs text-ink-muted line-clamp-2">{item.description}</div>
                <div className="text-[11px] font-mono-num text-ink-muted">
                  {item.createdAt} {item.screenshotName ? `· 附件：${item.screenshotName}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
