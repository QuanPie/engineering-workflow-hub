import { useEffect, useMemo, useState } from "react";
import { addHandoverCases, listCases, listHandovers, removeHandoverCase } from "../api";
import { useElapsedTimer } from "../hooks/useElapsedTimer";
import type { Case, HandoverSummary } from "../types";
import { HandoverResultModal } from "./handover/HandoverResultModal";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface CaseListModalsProps {
  cases: Case[];
  setCases: (c: Case[]) => void;
  handovers: HandoverSummary[];
  setHandovers: (h: HandoverSummary[]) => void;
  handoverId: string;
  selectedIds: Set<string>;
  setSelectedIds: (s: Set<string>) => void;
  setToast: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  showAddToHandover: boolean;
  setShowAddToHandover: (v: boolean) => void;
  targetHandoverId: string;
  setTargetHandoverId: (v: string) => void;
  addingToHandover: boolean;
  setAddingToHandover: (v: boolean) => void;
  showRemoveFromHandover: boolean;
  setShowRemoveFromHandover: (v: boolean) => void;
  resultHandoverId: string | null;
  setResultHandoverId: (v: string | null) => void;
}

interface MissingLocItem {
  id: string;
  name: string;
  kind: "free" | "transferable" | "blocked";
  fromBatch: string | null;
}

export function CaseListModals(p: CaseListModalsProps) {
  const [confirmAddOpen, setConfirmAddOpen] = useState(false);
  const [selectedLocIdsToAdd, setSelectedLocIdsToAdd] = useState<string[]>([]);
  const batchElapsed = useElapsedTimer(p.addingToHandover);

  useEffect(() => {
    if (!p.showAddToHandover) {
      setConfirmAddOpen(false);
      setSelectedLocIdsToAdd([]);
    }
  }, [p.showAddToHandover]);

  const refreshAll = async () => {
    const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
    p.setCases(casesRes.data ?? []);
    p.setHandovers(handoversRes.data ?? []);
  };

  const selectedCases = useMemo(
    () => p.cases.filter((c) => p.selectedIds.has(c.id)),
    [p.cases, p.selectedIds],
  );

  const plannedHandovers = useMemo(
    () => p.handovers.filter((h) => h.status === "planned"),
    [p.handovers],
  );

  const targetHandover = useMemo(
    () => plannedHandovers.find((h) => h.id === p.targetHandoverId),
    [plannedHandovers, p.targetHandoverId],
  );

  const missingLocations = useMemo<MissingLocItem[]>(() => {
    if (!targetHandover) return [];
    const targetLocSet = new Set(targetHandover.location_ids ?? []);
    const seen = new Map<string, string>();
    for (const c of selectedCases) {
      if (c.primary_location_id && !targetLocSet.has(c.primary_location_id)) {
        seen.set(c.primary_location_id, c.primary_location_name ?? c.primary_location_id);
      }
    }
    const items: MissingLocItem[] = [];
    for (const [id, name] of seen.entries()) {
      let kind: MissingLocItem["kind"] = "free";
      let fromBatch: string | null = null;
      for (const h of plannedHandovers) {
        if (h.id === targetHandover.id) continue;
        if ((h.location_ids ?? []).includes(id)) {
          const hasCases = (h.locked_location_ids ?? []).includes(id);
          kind = hasCases ? "blocked" : "transferable";
          fromBatch = h.name;
          break;
        }
      }
      items.push({ id, name, kind, fromBatch });
    }
    return items;
  }, [targetHandover, selectedCases, plannedHandovers]);

  const openAddConfirm = () => {
    setSelectedLocIdsToAdd(missingLocations.filter((m) => m.kind === "free").map((m) => m.id));
    setConfirmAddOpen(true);
  };

  const executeAdd = async () => {
    if (!p.targetHandoverId) return;
    p.setAddingToHandover(true);
    p.setError(null);
    try {
      const transferableSet = new Set(
        missingLocations.filter((m) => m.kind === "transferable").map((m) => m.id),
      );
      const transferIds = selectedLocIdsToAdd.filter((id) => transferableSet.has(id));
      const addRes = await addHandoverCases(
        p.targetHandoverId,
        Array.from(p.selectedIds),
        selectedLocIdsToAdd.length > 0
          ? {
              add_location_ids: selectedLocIdsToAdd,
              transfer_location_ids: transferIds.length > 0 ? transferIds : undefined,
            }
          : undefined,
      );
      await refreshAll();
      const targetName = targetHandover?.name ?? p.targetHandoverId;
      setConfirmAddOpen(false);
      p.setShowAddToHandover(false);
      p.setSelectedIds(new Set());
      const rejected = addRes.data.rejected ?? [];
      const locSuffix =
        selectedLocIdsToAdd.length > 0 ? `，並納入 ${selectedLocIdsToAdd.length} 個區域` : "";
      p.setToast(
        rejected.length > 0
          ? `已加入 ${addRes.data.added} 筆至「${targetName}」${locSuffix}，${rejected.length} 筆被略過（${rejected[0].reason}）`
          : `已將 ${addRes.data.added} 筆案件加入「${targetName}」${locSuffix}`,
      );
    } catch (e) {
      p.setError(String((e as Error)?.message ?? e));
    } finally {
      p.setAddingToHandover(false);
    }
  };

  return (
    <>
      <Dialog
        open={p.showAddToHandover}
        onClose={() => p.setShowAddToHandover(false)}
        dirty={Boolean(p.targetHandoverId) && !p.addingToHandover}
        closeOnBackdropClick={!p.addingToHandover}
        closeOnEscape={!p.addingToHandover}
        ariaLabelledBy="case-list-add-handover-title"
        panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 motion-reduce:transition-none"
      >
        {({ requestClose }) => (
        <>
        <h3 id="case-list-add-handover-title" className="text-lg font-bold text-ink">加入點交批次（已選 {p.selectedIds.size} 筆）</h3>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">選擇點交批次</label>
            {(() => {
              const plannedIds = new Set(plannedHandovers.map((h) => h.id));
              const allAlreadyInPlanned = selectedCases.length > 0 && selectedCases.every((c) => (c.handover_ids ?? []).some((hid) => plannedIds.has(hid)));
              const available = allAlreadyInPlanned ? [] : plannedHandovers;
              if (available.length === 0) {
                return (
                  <div className="text-xs text-ink-muted py-2">
                    {plannedIds.size > 0
                      ? "所選案件皆已加入預定點交批次（同一案件不可同時屬於多個預定批次）。"
                      : "目前尚無預定中的點交批次，請先前往「點交批次」頁面新增。"}
                  </div>
                );
              }
              return (
                <StitchSelect
                  ariaLabel="選擇點交批次"
                  placeholder="請選擇點交批次"
                  value={p.targetHandoverId}
                  onChange={p.setTargetHandoverId}
                  options={available.map((h) => ({
                    value: h.id,
                    label: `${h.name}${h.planned_date ? ` (${String(h.planned_date).slice(0, 10)})` : ""}`,
                  }))}
                />
              );
            })()}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={requestClose} className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors">取消</button>
            <button
              type="button"
              disabled={p.addingToHandover || !p.targetHandoverId}
              onClick={openAddConfirm}
              className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50"
            >
              下一步
            </button>
          </div>
        </div>
        </>
        )}
      </Dialog>

      <Dialog
        open={confirmAddOpen}
        onClose={() => { if (!p.addingToHandover) setConfirmAddOpen(false); }}
        closeOnBackdropClick={!p.addingToHandover}
        closeOnEscape={!p.addingToHandover}
        ariaLabel="確認加入點交批次"
        panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 motion-reduce:transition-none"
      >
        <h3 className="text-base font-bold text-ink">確認加入點交批次</h3>
        <p className="text-sm text-ink-muted">
          確定要將已選取的 <span className="font-mono-num font-bold text-ink">{p.selectedIds.size}</span> 筆案件加入「
          <span className="font-semibold text-ink">{targetHandover?.name ?? p.targetHandoverId}</span>」嗎？
        </p>

        {missingLocations.length > 0 && (
          <div className="rounded-2xl border border-border bg-surface-muted/40 p-3 space-y-2 text-xs">
            <div className="font-semibold text-ink">以下所選案件的主區域尚未納入此批次，是否一併加入？</div>
            <div className={`space-y-1.5 ${missingLocations.length > 4 ? "max-h-40 overflow-y-auto" : ""}`}>
              {missingLocations.map((loc) =>
                loc.kind === "blocked" ? (
                  <div key={loc.id} className="text-warning">
                    • {loc.name}（已在「{loc.fromBatch}」且有案件，僅加入案件）
                  </div>
                ) : (
                  <label key={loc.id} className="flex items-start gap-2 cursor-pointer text-ink">
                    <input
                      type="checkbox"
                      checked={selectedLocIdsToAdd.includes(loc.id)}
                      onChange={(e) =>
                        setSelectedLocIdsToAdd((prev) =>
                          e.target.checked ? [...prev, loc.id] : prev.filter((id) => id !== loc.id),
                        )
                      }
                      className="mt-0.5 rounded-xl border-border text-primary"
                    />
                    <span>
                      {loc.kind === "transferable"
                        ? `${loc.name}（原屬「${loc.fromBatch}」，勾選將改排至此批次）`
                        : `${loc.name}（加入此點交批次）`}
                    </span>
                  </label>
                ),
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={p.addingToHandover}
            onClick={() => setConfirmAddOpen(false)}
            className="h-9 px-3.5 rounded-xl border border-border text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50 transition-colors"
          >
            返回
          </button>
          <button
            type="button"
            disabled={p.addingToHandover}
            onClick={() => void executeAdd()}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors active:translate-y-px disabled:opacity-50"
          >
            {p.addingToHandover ? (batchElapsed > 0 ? `加入中（${batchElapsed} 秒）...` : "加入中...") : "確認加入"}
          </button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(p.showRemoveFromHandover && p.handoverId)}
        onClose={() => { if (!p.addingToHandover) p.setShowRemoveFromHandover(false); }}
        closeOnBackdropClick={!p.addingToHandover}
        closeOnEscape={!p.addingToHandover}
        ariaLabelledBy="case-list-remove-handover-title"
        panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 motion-reduce:transition-none"
      >
        <h3 id="case-list-remove-handover-title" className="text-lg font-bold text-danger">確認移出點交批次</h3>
        <p className="text-sm text-ink">
          確定要將選取的 <span className="font-mono-num font-bold">{p.selectedIds.size}</span> 筆案件從「
          <span className="font-semibold">{p.handovers.find((h) => h.id === p.handoverId)?.name ?? p.handoverId}</span>」移出嗎？此操作將保留軟移除紀錄並寫入稽核軌跡。
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => p.setShowRemoveFromHandover(false)} className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors">取消</button>
          <button
            type="button"
            disabled={p.addingToHandover}
            onClick={async () => {
              p.setAddingToHandover(true);
              p.setError(null);
              try {
                const ids = Array.from(p.selectedIds);
                await Promise.all(ids.map((cid) => removeHandoverCase(p.handoverId, cid)));
                await refreshAll();
                p.setSelectedIds(new Set());
                p.setShowRemoveFromHandover(false);
                p.setToast(`已從點交批次移出 ${ids.length} 件案件`);
              } catch (err) {
                p.setError(String((err as Error)?.message ?? err));
              } finally {
                p.setAddingToHandover(false);
              }
            }}
            className="px-4 py-2 rounded-2xl bg-danger hover:opacity-90 text-white text-sm font-semibold transition-opacity active:translate-y-px disabled:opacity-50"
          >
            {p.addingToHandover ? (batchElapsed > 0 ? `移出中（${batchElapsed} 秒）...` : "移出中...") : "確認移出"}
          </button>
        </div>
      </Dialog>

      <HandoverResultModal
        handoverId={p.resultHandoverId}
        onClose={() => p.setResultHandoverId(null)}
        onSuccess={async (message) => {
          await refreshAll();
          p.setToast(message);
        }}
      />
    </>
  );
}
