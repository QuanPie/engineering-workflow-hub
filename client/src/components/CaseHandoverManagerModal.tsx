import { useState } from "react";
import {
  addHandoverCases,
  deleteHandover,
  listHandovers,
  removeHandoverCase,
  updateHandover,
} from "../api";
import type { HandoverSummary } from "../types";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";

interface CaseHandoverManagerModalProps {
  open: boolean;
  caseId: string;
  activeHandoverId: string | null | undefined;
  isHardTerminal: boolean;
  busy: boolean;
  handoversList: HandoverSummary[];
  onHandoversListChange: (list: HandoverSummary[]) => void;
  onBusyChange: (busy: boolean) => void;
  onError: (err: string | null) => void;
  onMessage: (msg: string) => void;
  onReload: () => Promise<void> | void;
  onClose: () => void;
}

export function CaseHandoverManagerModal({
  open,
  caseId,
  activeHandoverId,
  isHardTerminal,
  busy,
  handoversList,
  onHandoversListChange,
  onBusyChange,
  onError,
  onMessage,
  onReload,
  onClose,
}: CaseHandoverManagerModalProps) {
  const [editingHandoverId, setEditingHandoverId] = useState<string | null>(null);
  const [editHandoverName, setEditHandoverName] = useState("");
  const [editHandoverDate, setEditHandoverDate] = useState("");
  const [confirmAction, setConfirmAction] = useState<
    { kind: "edit" | "delete"; handover: HandoverSummary } | null
  >(null);

  const executeEdit = async (h: HandoverSummary) => {
    onBusyChange(true);
    onError(null);
    try {
      await updateHandover(h.id, {
        name: editHandoverName.trim(),
        planned_date: editHandoverDate || null,
      });
      const r = await listHandovers();
      onHandoversListChange(r.data ?? []);
      setEditingHandoverId(null);
      onMessage("已更新點交批次");
    } catch (err) {
      onError(String((err as Error)?.message ?? err));
    } finally {
      onBusyChange(false);
    }
  };

  const executeDelete = async (h: HandoverSummary) => {
    onBusyChange(true);
    onError(null);
    try {
      await deleteHandover(h.id);
      const r = await listHandovers();
      onHandoversListChange(r.data ?? []);
      onMessage(`已刪除點交批次「${h.name}」`);
    } catch (err) {
      onError(String((err as Error)?.message ?? err));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      panelClassName="w-full max-w-lg bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
    >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink">編輯點交批次</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-surface-muted text-ink-muted"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="overflow-y-auto space-y-2 pr-1">
          {handoversList.length === 0 ? (
            <div className="text-sm text-ink-muted py-6 text-center">尚無點交批次</div>
          ) : (
            handoversList.map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5"
              >
                {editingHandoverId === h.id ? (
                  <div className="space-y-2.5 text-sm">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">批次名稱</label>
                      <input
                        type="text"
                        value={editHandoverName}
                        onChange={(e) => setEditHandoverName(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-border bg-surface text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">預計點交時間</label>
                      <input
                        type="date"
                        value={editHandoverDate}
                        onChange={(e) => setEditHandoverDate(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingHandoverId(null)}
                        className="px-3 py-1.5 rounded-lg border border-border text-xs text-ink hover:bg-surface-muted"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={busy || !editHandoverName.trim()}
                        onClick={() => setConfirmAction({ kind: "edit", handover: h })}
                        className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50"
                      >
                        儲存
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{h.name}</div>
                      <div className="text-xs text-ink-muted font-mono-num">
                        預計點交：{h.planned_date ? String(h.planned_date).slice(0, 10) : "未指定"} ·{" "}
                        {h.total_cases ?? 0} 筆案件
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {activeHandoverId === h.id ? (
                        <button
                          type="button"
                          disabled={busy || isHardTerminal || h.status !== "planned"}
                          onClick={async () => {
                            onBusyChange(true);
                            onError(null);
                            try {
                              await removeHandoverCase(h.id, caseId);
                              const r = await listHandovers();
                              onHandoversListChange(r.data ?? []);
                              onMessage(`已將本案從「${h.name}」移除`);
                              await onReload();
                            } catch (err) {
                              onError(String((err as Error)?.message ?? err));
                            } finally {
                              onBusyChange(false);
                            }
                          }}
                          className="h-8 px-2.5 rounded-lg border border-danger/40 bg-surface hover:bg-danger-bg/40 text-xs font-medium text-danger disabled:opacity-50"
                        >
                          刪除
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            busy ||
                            isHardTerminal ||
                            h.status !== "planned" ||
                            Boolean(activeHandoverId)
                          }
                          onClick={async () => {
                            onBusyChange(true);
                            onError(null);
                            try {
                              const addRes = await addHandoverCases(h.id, [caseId]);
                              const r = await listHandovers();
                              onHandoversListChange(r.data ?? []);
                              const rej = addRes.data.rejected?.[0];
                              if (rej) {
                                onError(`無法加入：${rej.reason}`);
                              } else {
                                onMessage(`已將本案加入「${h.name}」`);
                                await onReload();
                              }
                            } catch (err) {
                              onError(String((err as Error)?.message ?? err));
                            } finally {
                              onBusyChange(false);
                            }
                          }}
                          className="h-8 px-2.5 rounded-lg border border-primary/40 bg-surface hover:bg-primary-light/50 text-xs font-medium text-primary disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted disabled:border-border disabled:hover:bg-surface-muted"
                        >
                          加入
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <ConfirmDialog
          open={confirmAction !== null}
          title={confirmAction?.kind === "delete" ? "確認刪除點交批次" : "確認更新點交批次"}
          description={
            confirmAction?.kind === "delete"
              ? `確定要刪除「${confirmAction.handover.name}」？（不會刪除案件本身）`
              : `確定要儲存「${editHandoverName.trim()}」的變更嗎？`
          }
          confirmLabel={confirmAction?.kind === "delete" ? "確認刪除" : "確認儲存"}
          danger={confirmAction?.kind === "delete"}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            const action = confirmAction;
            setConfirmAction(null);
            if (!action) return;
            if (action.kind === "delete") void executeDelete(action.handover);
            else void executeEdit(action.handover);
          }}
        />
    </Dialog>
  );
}
