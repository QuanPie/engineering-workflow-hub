import { useEffect, useState } from "react";
import { assignHandoverEngineers, deleteHandover, updateHandover } from "../../api";
import type { HandoverSummary } from "../../types";
import { StitchSelect } from "../StitchSelect";

interface HandoverManagerModalProps {
  open: boolean;
  handovers: HandoverSummary[];
  onClose: () => void;
  onCreateClick?: () => void;
  onUpdated: (message: string) => Promise<void> | void;
}

export function HandoverManagerModal({
  open,
  handovers,
  onClose,
  onCreateClick,
  onUpdated,
}: HandoverManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editSigner, setEditSigner] = useState("");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setCancellingId(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[85vh] flex flex-col bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-ink">編輯點交批次</h3>
          <div className="flex items-center gap-2">
            {onCreateClick && (
              <button
                type="button"
                onClick={onCreateClick}
                className="h-8 px-3 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[15px]">add</span>
                <span>新增點交批次</span>
              </button>
            )}
            <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink text-sm">
              關閉
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-danger-bg border border-danger/30 text-danger rounded-lg px-3 py-2 text-xs">{error}</div>
        )}

        <div className={`space-y-2 pr-1 ${editingId ? "overflow-visible" : "overflow-y-auto"}`}>
          {handovers.length === 0 ? (
            <div className="text-sm text-ink-muted py-6 text-center">尚無點交批次</div>
          ) : (
            handovers.map((h) => {
              const isCompleted = h.status === "completed";
              const isEditing = editingId === h.id;
              const isCancelling = cancellingId === h.id;
              return (
                <div key={h.id} className={`rounded-xl border border-border bg-surface p-3.5 space-y-2.5 ${isEditing ? "relative z-20" : ""}`}>
                  {isEditing ? (
                    <div className="space-y-3 text-sm">
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">批次名稱</label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">預計點交時間</label>
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          onClick={(e) => e.currentTarget.showPicker?.()}
                          className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num cursor-pointer transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">點交簽署人</label>
                        <StitchSelect
                          ariaLabel="點交簽署人"
                          value={editSigner}
                          onChange={setEditSigner}
                          options={[
                            { value: "", label: "未指定" },
                            { value: "王監造", label: "王監造" },
                            { value: "陳主任", label: "陳主任" },
                            { value: "林經理", label: "林經理" },
                            { value: "業主代表", label: "業主代表" },
                          ]}
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-border text-xs text-ink"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={busy || !editName.trim()}
                          onClick={async () => {
                            setBusy(true);
                            setError(null);
                            try {
                              await Promise.all([
                                updateHandover(h.id, {
                                  name: editName.trim(),
                                  planned_date: editDate || null,
                                }),
                                assignHandoverEngineers(h.id, editSigner ? [editSigner] : []),
                              ]);
                              setEditingId(null);
                              await onUpdated(`已更新點交批次「${editName.trim()}」`);
                            } catch (err) {
                              setError(String((err as Error)?.message ?? err));
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-50"
                        >
                          儲存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-ink truncate">{h.name}</span>
                          {h.locations?.map((location) => <span key={location.id} className="px-2 py-0.5 rounded-full bg-white border border-border text-[10px] text-ink-muted">{location.name}</span>)}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              isCompleted ? "bg-success-bg text-success" : "bg-primary-light text-primary"
                            }`}
                          >
                            {isCompleted ? "已完成" : "預定中"}
                          </span>
                        </div>
                        <div className="text-xs text-ink-muted font-mono-num">
                          預定日：{h.planned_date ? String(h.planned_date).slice(0, 10) : "未設定"} · {h.total_cases} 件
                          {h.assignees?.length > 0 ? ` · 簽署人：${h.assignees.join("、")}` : ""}
                        </div>
                      </div>
                      {!isCompleted && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(h.id);
                              setEditName(h.name);
                              setEditDate(h.planned_date ? String(h.planned_date).slice(0, 10) : "");
                              setEditSigner(h.assignees?.[0] ?? "");
                              setCancellingId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-border text-xs text-ink hover:bg-surface-muted"
                          >
                            編輯
                          </button>
                          {isCancelling ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  await deleteHandover(h.id);
                                  setCancellingId(null);
                                  await onUpdated(`已取消點交批次「${h.name}」`);
                                } catch (err) {
                                  setError(String((err as Error)?.message ?? err));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-danger text-white text-xs font-semibold"
                            >
                              確認取消批次
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCancellingId(h.id)}
                              className="px-2.5 py-1 rounded-lg border border-danger/30 text-danger text-xs hover:bg-danger-bg"
                            >
                              取消批次
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
