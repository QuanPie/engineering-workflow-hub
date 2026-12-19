import { useCallback, useEffect, useState } from "react";
import { listAllFeedbacks, updateFeedback } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { RefreshButton } from "../components/RefreshButton";
import { StitchSelect } from "../components/StitchSelect";
import { useEscapeKey } from "../hooks/useEscapeKey";
import type { FeedbackItem, FeedbackListSummary } from "../types";

function formatTime(iso: string | null): string {
  return iso ? iso.slice(0, 16).replace("T", " ") : "—";
}

const STATUS_LABEL: Record<FeedbackItem["status"], string> = {
  open: "待處理",
  resolved: "已修復",
  completed: "處理完成",
};

const REPORT_TYPE_OPTIONS = [
  { value: "all", label: "全部" },
  { value: "系統問題", label: "系統問題" },
  { value: "功能建議", label: "功能建議" },
  { value: "介面錯誤", label: "介面錯誤" },
];

const MAX_NOTE_LENGTH = 2000;
const MIN_NOTE_LENGTH = 2;

interface PendingStatusChange {
  item: FeedbackItem;
  nextStatus: FeedbackItem["status"];
}

export default function AdminFeedback() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [summary, setSummary] = useState<FeedbackListSummary>({ total: 0, open: 0, resolved: 0, completed: 0 });
  const [statusFilter, setStatusFilter] = useState<"all" | FeedbackItem["status"]>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);
  const [pendingStatus, setPendingStatus] = useState<PendingStatusChange | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  useEscapeKey(Boolean(notice), () => setNotice(null));

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setErr(null);
    try {
      const res = await listAllFeedbacks({
        status: statusFilter,
        report_type: typeFilter,
        q: keyword.trim() || undefined,
      });
      setItems(res.data ?? []);
      setSummary(res.summary ?? { total: 0, open: 0, resolved: 0, completed: 0 });
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "載入意見回報失敗");
      return false;
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, keyword]);

  useEffect(() => {
    void load();
  }, [load]);

  const requestStatusChange = (item: FeedbackItem, nextStatus: FeedbackItem["status"]) => {
    if (nextStatus === item.status) return;
    setPendingStatus({ item, nextStatus });
  };

  const confirmStatusChange = async (reason?: string) => {
    if (!pendingStatus) return;
    const { item, nextStatus } = pendingStatus;
    const trimmedReason = reason?.trim() ?? "";
    setPendingStatus(null);
    setSavingId(item.id);
    setErr(null);
    try {
      await updateFeedback(item.id, {
        status: nextStatus,
        ...(trimmedReason ? { admin_note: trimmedReason } : {}),
      });
      setNotice({
        title: "狀態已更新",
        message: `${item.id} 已從「${STATUS_LABEL[item.status]}」更新為「${STATUS_LABEL[nextStatus]}」`,
      });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "更新狀態失敗");
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNote = async (item: FeedbackItem) => {
    const trimmed = noteDraft.trim();
    if (trimmed.length < MIN_NOTE_LENGTH) {
      setErr(`回覆內容不可為空白，且至少需 ${MIN_NOTE_LENGTH} 個字`);
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setErr(`回覆內容不可超過 ${MAX_NOTE_LENGTH} 字`);
      return;
    }
    if (trimmed === (item.admin_note ?? "").trim()) {
      setErr("回覆內容尚未變更");
      return;
    }
    setSavingId(item.id);
    setErr(null);
    try {
      await updateFeedback(item.id, { admin_note: trimmed });
      setEditingId(null);
      setNoteDraft("");
      setNotice({
        title: "回覆已儲存",
        message: `${item.id} 管理員回覆已更新並記錄於稽核日誌。`,
      });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "儲存回覆失敗");
    } finally {
      setSavingId(null);
    }
  };

  const needsReason =
    pendingStatus !== null &&
    (pendingStatus.nextStatus === "open" ||
      ((pendingStatus.nextStatus === "resolved" || pendingStatus.nextStatus === "completed") &&
        !pendingStatus.item.admin_note?.trim()));

  return (
    <div className="space-y-5 pb-20 md:pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold text-ink">意見回報紀錄</h1>
          <p className="text-xs text-ink-muted mt-0.5">
            檢視所有使用者送出的系統問題、介面錯誤與功能建議，並維護處理狀態與回覆
          </p>
        </div>
        <RefreshButton onRefresh={load} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-surface border border-border rounded-xl p-4">
          <div className="text-xs font-semibold text-ink-muted">總回報筆數</div>
          <div className="text-2xl font-bold font-mono-num text-ink mt-1">{summary.total}</div>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <div className="text-xs font-semibold text-ink-muted">待處理</div>
          <div className="text-2xl font-bold font-mono-num text-warning mt-1">{summary.open}</div>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <div className="text-xs font-semibold text-ink-muted">已修復</div>
          <div className="text-2xl font-bold font-mono-num text-primary mt-1">{summary.resolved}</div>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <div className="text-xs font-semibold text-ink-muted">處理完成</div>
          <div className="text-2xl font-bold font-mono-num text-success mt-1">{summary.completed}</div>
        </div>
      </div>

      {err && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-xl px-4 py-2.5 text-xs font-medium flex items-center justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} className="underline">關閉</button>
        </div>
      )}

      <div className="bg-surface border border-border rounded-xl shadow-sm overflow-visible">
        <div className="px-4 py-3 border-b border-border rounded-t-xl flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-canvas/40 relative z-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-center gap-2.5 w-full lg:w-auto">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋單號、標題、說明或回報人..."
              className="h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink w-full sm:col-span-2 lg:w-64 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
            <StitchSelect
              ariaLabel="狀態篩選"
              prefix="狀態"
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as "all" | FeedbackItem["status"])}
              className="w-full lg:w-40"
              options={[
                { value: "all", label: "全部" },
                { value: "open", label: "待處理" },
                { value: "resolved", label: "已修復" },
                { value: "completed", label: "處理完成" },
              ]}
            />
            <StitchSelect
              ariaLabel="回報類型篩選"
              prefix="類型"
              value={typeFilter}
              onChange={setTypeFilter}
              className="w-full lg:w-44"
              options={REPORT_TYPE_OPTIONS}
            />
          </div>
          <span className="text-xs font-mono-num text-ink-muted text-right lg:text-left shrink-0">顯示 {items.length} 筆</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-ink-muted">載入中...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">目前沒有符合條件的意見回報</div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const isEditing = editingId === item.id;
              const isSaving = savingId === item.id;
              const trimmedDraft = noteDraft.trim();
              const isUnchanged = trimmedDraft === (item.admin_note ?? "").trim();
              const canSaveNote =
                !isSaving &&
                trimmedDraft.length >= MIN_NOTE_LENGTH &&
                trimmedDraft.length <= MAX_NOTE_LENGTH &&
                !isUnchanged;

              return (
                <li key={item.id} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="w-full sm:flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-num font-bold text-primary">{item.id}</span>
                        <span className="px-2 py-0.5 rounded bg-surface-muted text-ink-muted font-medium">
                          {item.report_type}
                        </span>
                        <span className="text-ink-muted">· {item.affected_page}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            item.status === "completed"
                              ? "bg-success-bg text-success"
                              : item.status === "resolved"
                                ? "bg-primary-light text-primary"
                                : "bg-warning-bg text-warning"
                          }`}
                        >
                          {STATUS_LABEL[item.status]}
                        </span>
                      </div>
                      <h2 className="text-sm font-bold text-ink">{item.title}</h2>
                      <p className="text-xs text-ink-muted whitespace-pre-wrap leading-relaxed">
                        {item.description}
                      </p>
                      <div className="text-[11px] text-ink-muted font-mono-num pt-0.5">
                        回報人：{item.created_by_name || item.created_by_login || item.created_by}
                        {" · "}
                        {formatTime(item.created_at)}
                        {item.screenshot_name ? ` · 附件：${item.screenshot_name}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t border-border/50 sm:border-t-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(isEditing ? null : item.id);
                          setNoteDraft(item.admin_note ?? "");
                          setErr(null);
                        }}
                        className="h-8 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink"
                      >
                        {isEditing ? "取消回覆" : item.admin_note ? "編輯回覆" : "回覆"}
                      </button>
                      <StitchSelect
                        ariaLabel={`更新 ${item.id} 狀態`}
                        value={item.status}
                        onChange={(v) => requestStatusChange(item, v as FeedbackItem["status"])}
                        disabled={isSaving}
                        className="w-28"
                        buttonClassName="h-8 px-2.5 text-xs"
                        options={[
                          { value: "open", label: "待處理" },
                          { value: "resolved", label: "已修復" },
                          { value: "completed", label: "處理完成" },
                        ]}
                      />
                    </div>
                  </div>

                  {!isEditing && item.admin_note && (
                    <div className="text-xs bg-primary-light/60 text-primary rounded-lg px-3 py-2">
                      管理員回覆：{item.admin_note}
                      {item.resolved_at ? `（更新於 ${formatTime(item.resolved_at)}）` : ""}
                    </div>
                  )}

                  {isEditing && (
                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={3}
                        maxLength={MAX_NOTE_LENGTH}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="輸入處理說明或回覆給回報人（至少 2 個字）..."
                        className="w-full rounded-lg border border-border bg-surface p-2.5 text-xs text-ink focus:outline-none focus:border-primary"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-ink-muted font-mono-num">
                          {trimmedDraft.length} / {MAX_NOTE_LENGTH} 字
                          {trimmedDraft.length > 0 && trimmedDraft.length < MIN_NOTE_LENGTH && (
                            <span className="text-danger ml-2">至少需 {MIN_NOTE_LENGTH} 個字</span>
                          )}
                          {trimmedDraft.length >= MIN_NOTE_LENGTH && isUnchanged && (
                            <span className="text-warning ml-2">尚未修改內容</span>
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setNoteDraft("");
                            }}
                            className="h-8 px-3 rounded-lg border border-border text-xs text-ink hover:bg-surface-muted"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={!canSaveNote}
                            onClick={() => void handleSaveNote(item)}
                            className="h-8 px-3 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-40"
                          >
                            {isSaving ? "儲存中..." : "儲存回覆"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={pendingStatus !== null}
        title={
          pendingStatus
            ? `確認更新為「${STATUS_LABEL[pendingStatus.nextStatus]}」？`
            : ""
        }
        description={
          pendingStatus
            ? `${pendingStatus.item.id}（${pendingStatus.item.title}）目前狀態為「${STATUS_LABEL[pendingStatus.item.status]}」，確定要變更為「${STATUS_LABEL[pendingStatus.nextStatus]}」嗎？`
            : ""
        }
        confirmLabel="確認更新"
        cancelLabel="取消"
        requireReason={needsReason}
        reasonPlaceholder={
          pendingStatus?.nextStatus === "open"
            ? "請輸入退回「待處理」的原因說明（必填）"
            : "請輸入處理說明或修復方式（必填）"
        }
        danger={pendingStatus?.nextStatus === "open"}
        onConfirm={(reason) => void confirmStatusChange(reason)}
        onCancel={() => setPendingStatus(null)}
      />

      {notice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-notice-title"
          onClick={() => setNotice(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white/95 backdrop-blur-md p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-success">
                <span className="material-symbols-outlined text-[22px]">check_circle</span>
                <h3 id="feedback-notice-title" className="text-lg font-bold text-ink">
                  {notice.title}
                </h3>
              </div>
              <p className="text-sm text-ink-muted leading-relaxed">{notice.message}</p>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="min-h-[40px] px-5 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors"
              >
                確定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
