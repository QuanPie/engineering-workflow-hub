import { addHandoverCases, createHandover, listCases, listHandovers, removeHandoverCase } from "../api";
import type { Case, HandoverCandidate, HandoverSummary, LocationItem } from "../types";
import { HandoverManagerModal } from "./handover/HandoverBatchModals";
import { HandoverResultModal } from "./handover/HandoverResultModal";
import { StitchSelect } from "./StitchSelect";

interface CaseListModalsProps {
  cases: Case[];
  setCases: (c: Case[]) => void;
  handovers: HandoverSummary[];
  setHandovers: (h: HandoverSummary[]) => void;
  handoverId: string;
  selectedIds: Set<string>;
  setSelectedIds: (s: Set<string>) => void;
  today: string;
  setToast: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  showAddToHandover: boolean;
  setShowAddToHandover: (v: boolean) => void;
  targetHandoverId: string;
  setTargetHandoverId: (v: string) => void;
  addingToHandover: boolean;
  setAddingToHandover: (v: boolean) => void;
  showCreateHandover: boolean;
  setShowCreateHandover: (v: boolean) => void;
  newHandoverName: string;
  setNewHandoverName: (v: string) => void;
  newHandoverDate: string;
  setNewHandoverDate: (v: string) => void;
  confirmingHandover: boolean;
  setConfirmingHandover: (v: boolean) => void;
  creatingHandover: boolean;
  setCreatingHandover: (v: boolean) => void;
  locations: LocationItem[];
  selectedLocationIds: string[];
  setSelectedLocationIds: (ids: string[]) => void;
  candidates: HandoverCandidate[];
  selectedCandidateIds: string[];
  setSelectedCandidateIds: (fn: (ids: string[]) => string[]) => void;
  candidateLoading: boolean;
  showRemoveFromHandover: boolean;
  setShowRemoveFromHandover: (v: boolean) => void;
  resultHandoverId: string | null;
  setResultHandoverId: (v: string | null) => void;
  showHandoverManager: boolean;
  setShowHandoverManager: (v: boolean) => void;
}

export function CaseListModals(p: CaseListModalsProps) {
  const refreshAll = async () => {
    const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
    p.setCases(casesRes.data ?? []);
    p.setHandovers(handoversRes.data ?? []);
  };

  return (
    <>
      {p.showAddToHandover && (
        <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={() => p.setShowAddToHandover(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4">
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
                    return <div className="text-xs text-ink-muted py-2">{plannedIds.size > 0 ? "所選案件皆已加入預定點交批次（同一案件不可同時屬於多個預定批次）。" : "目前尚無預定中的點交批次，請先點擊右上角「編輯點交批次」新增。"}</div>;
                  }
                  return (
                    <StitchSelect
                      ariaLabel="選擇點交批次"
                      placeholder="請選擇點交批次"
                      value={p.targetHandoverId}
                      onChange={p.setTargetHandoverId}
                      options={available.map((h) => ({ value: h.id, label: `${h.name}${h.planned_date ? ` (${String(h.planned_date).slice(0, 10)})` : ""}` }))}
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
          </div>
        </div>
      )}

      {p.showCreateHandover && (() => {
        const defaultHandoverName = `${(p.newHandoverDate || p.today).replace(/-/g, "")}點交`;
        const resolvedHandoverName = p.newHandoverName.trim() || defaultHandoverName;
        return (
          <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={() => p.setShowCreateHandover(false)}>
            <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4">
              <h3 className="text-lg font-bold text-ink">{p.confirmingHandover ? "確認建立點交批次" : "新增點交批次"}</h3>
              {!p.confirmingHandover ? (
                <div className="space-y-3 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">點交區域 *</label>
                    <select multiple value={p.selectedLocationIds} onChange={(e) => p.setSelectedLocationIds(Array.from(e.target.selectedOptions, (o) => o.value))} className="w-full min-h-24 p-2 rounded-lg border border-border bg-surface">
                      {p.locations.map((l) => <option key={l.id} value={l.id}>{l.name}{l.drawing_code ? `（${l.drawing_code}）` : ""}</option>)}
                    </select>
                    <p className="text-[11px] text-ink-muted">可按住 Ctrl／Command 多選區域；至少選一個。</p>
                  </div>
                  {p.selectedLocationIds.length > 0 && (
                    <div className="max-h-36 overflow-auto rounded-lg border border-border p-2 space-y-1">
                      <div className="text-xs font-semibold">候選案件 {p.candidateLoading ? "載入中…" : `(${p.candidates.length})`}</div>
                      {p.candidates.map((candidate) => (
                        <label key={candidate.case_id} className="flex gap-2 text-xs">
                          <input type="checkbox" checked={p.selectedCandidateIds.includes(candidate.case_id)} onChange={(e) => p.setSelectedCandidateIds((ids) => e.target.checked ? [...ids, candidate.case_id] : ids.filter((id) => id !== candidate.case_id))} />
                          <span>{candidate.case_no} · {candidate.location_name} · {candidate.description}</span>
                        </label>
                      ))}
                      {!p.candidateLoading && p.candidates.length === 0 && <p className="text-xs text-ink-muted">選取區域沒有可納入的案件。</p>}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">群組（點交批次）名稱</label>
                    <input type="text" value={p.newHandoverName} onChange={(e) => p.setNewHandoverName(e.target.value)} placeholder={`留空預設為「${defaultHandoverName}」`} className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">預計點交時間 *</label>
                    <input type="date" required value={p.newHandoverDate} onChange={(e) => p.setNewHandoverDate(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num cursor-pointer transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none" />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => p.setShowCreateHandover(false)} className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted">取消</button>
                    <button type="button" disabled={!p.newHandoverDate || p.selectedLocationIds.length === 0 || p.candidateLoading} onClick={() => p.setConfirmingHandover(true)} className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50">下一步</button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-ink-muted">點交批次名稱</span>
                      {!p.newHandoverName.trim() && <span className="px-2 py-0.5 rounded bg-primary-light text-primary text-[11px] font-semibold">自動帶入預設名稱</span>}
                    </div>
                    <div className="text-base font-bold text-ink">{resolvedHandoverName}</div>
                    <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs"><span className="text-ink-muted">預計點交時間</span><span className="font-mono-num font-semibold text-ink">{p.newHandoverDate}</span></div>
                    <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs gap-2"><span className="text-ink-muted shrink-0">區域</span><span>{p.selectedLocationIds.map((id) => p.locations.find((l) => l.id === id)?.name).filter(Boolean).join("、")}</span></div>
                    <div className="text-xs text-ink-muted">已選 {p.selectedCandidateIds.length} 件候選案件</div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" disabled={p.creatingHandover} onClick={() => p.setConfirmingHandover(false)} className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted disabled:opacity-50">返回修改</button>
                    <button
                      type="button"
                      disabled={p.creatingHandover}
                      onClick={async () => {
                        p.setCreatingHandover(true);
                        p.setError(null);
                        try {
                          await createHandover({ name: resolvedHandoverName, planned_date: p.newHandoverDate, location_ids: p.selectedLocationIds, case_ids: p.selectedCandidateIds });
                          const listRes = await listHandovers();
                          p.setHandovers(listRes.data ?? []);
                          p.setShowCreateHandover(false);
                          p.setSelectedLocationIds([]);
                          p.setToast(`已建立點交批次「${resolvedHandoverName}」`);
                        } catch (e) {
                          p.setError(String((e as Error)?.message ?? e));
                        } finally {
                          p.setCreatingHandover(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
                    >
                      {p.creatingHandover ? "建立中..." : "確認建立"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {p.showRemoveFromHandover && p.handoverId && (
        <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={() => p.setShowRemoveFromHandover(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4">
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
          </div>
        </div>
      )}

      <HandoverResultModal
        handoverId={p.resultHandoverId}
        onClose={() => p.setResultHandoverId(null)}
        onSuccess={async (message) => {
          await refreshAll();
          p.setToast(message);
        }}
      />

      <HandoverManagerModal
        open={p.showHandoverManager}
        handovers={p.handovers}
        onClose={() => p.setShowHandoverManager(false)}
        onCreateClick={() => {
          p.setShowHandoverManager(false);
          p.setNewHandoverName("");
          p.setNewHandoverDate("");
          p.setConfirmingHandover(false);
          p.setShowCreateHandover(true);
        }}
        onUpdated={async (message) => {
          await refreshAll();
          p.setToast(message);
        }}
      />
    </>
  );
}
