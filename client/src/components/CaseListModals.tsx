import { addHandoverCases, listCases, listHandovers, removeHandoverCase } from "../api";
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

export function CaseListModals(p: CaseListModalsProps) {
  const refreshAll = async () => {
    const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
    p.setCases(casesRes.data ?? []);
    p.setHandovers(handoversRes.data ?? []);
  };

  return (
    <>
      <Dialog open={p.showAddToHandover} onClose={() => p.setShowAddToHandover(false)} panelClassName="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4">
        <h3 className="text-lg font-bold text-ink">加入點交批次（已選 {p.selectedIds.size} 筆）</h3>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">選擇點交批次</label>
            {(() => {
              const selectedCases = p.cases.filter((c) => p.selectedIds.has(c.id));
              const plannedIds = new Set(p.handovers.filter((h) => h.status === "planned").map((h) => h.id));
              const allAlreadyInPlanned = selectedCases.length > 0 && selectedCases.every((c) => (c.handover_ids ?? []).some((hid) => plannedIds.has(hid)));
              const available = allAlreadyInPlanned ? [] : p.handovers.filter((h) => h.status === "planned");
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
            <button type="button" onClick={() => p.setShowAddToHandover(false)} className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted">取消</button>
            <button
              type="button"
              disabled={p.addingToHandover || !p.targetHandoverId}
              onClick={async () => {
                p.setAddingToHandover(true);
                p.setError(null);
                try {
                  const addRes = await addHandoverCases(p.targetHandoverId, Array.from(p.selectedIds));
                  await refreshAll();
                  const targetName = p.handovers.find((h) => h.id === p.targetHandoverId)?.name ?? p.targetHandoverId;
                  p.setShowAddToHandover(false);
                  p.setSelectedIds(new Set());
                  const rejected = addRes.data.rejected ?? [];
                  p.setToast(rejected.length > 0 ? `已加入 ${addRes.data.added} 筆至「${targetName}」，${rejected.length} 筆被略過（${rejected[0].reason}）` : `已將 ${addRes.data.added} 筆案件加入「${targetName}」`);
                } catch (e) {
                  p.setError(String((e as Error)?.message ?? e));
                } finally {
                  p.setAddingToHandover(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
            >
              {p.addingToHandover ? "加入中..." : "確認加入"}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog open={Boolean(p.showRemoveFromHandover && p.handoverId)} onClose={() => p.setShowRemoveFromHandover(false)} panelClassName="w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4">
        <h3 className="text-lg font-bold text-danger">確認移出點交批次</h3>
        <p className="text-sm text-ink">
          確定要將選取的 <span className="font-mono-num font-bold">{p.selectedIds.size}</span> 筆案件從「
          <span className="font-semibold">{p.handovers.find((h) => h.id === p.handoverId)?.name ?? p.handoverId}</span>」移出嗎？此操作將保留軟移除紀錄並寫入稽核軌跡。
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => p.setShowRemoveFromHandover(false)} className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted">取消</button>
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
            className="px-4 py-2 rounded-lg bg-danger hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50"
          >
            {p.addingToHandover ? "移出中..." : "確認移出"}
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
