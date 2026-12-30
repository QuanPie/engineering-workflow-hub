import { useEffect, useState } from "react";
import { createHandover, getHandoverCandidates } from "../../api";
import type { HandoverCandidate, LocationItem } from "../../types";
import { Dialog } from "../Dialog";
import { HandoverLocationDropdown } from "./HandoverLocationDropdown";

interface HandoverCreateModalProps {
  open: boolean;
  locations: LocationItem[];
  today: string;
  onClose: () => void;
  onCreated: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
}

export function HandoverCreateModal({
  open,
  locations,
  today,
  onClose,
  onCreated,
  onError,
}: HandoverCreateModalProps) {
  const [name, setName] = useState("");
  const [plannedDate, setPlannedDate] = useState("");
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<HandoverCandidate[]>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [creating, setCreating] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName("");
      setPlannedDate("");
      setSelectedLocationIds([]);
      setCandidates([]);
      setSelectedCandidateIds([]);
      setConfirming(false);
      setCreating(false);
      setLocalError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || selectedLocationIds.length === 0) {
      setCandidates([]);
      setSelectedCandidateIds([]);
      return;
    }
    let active = true;
    setCandidateLoading(true);
    getHandoverCandidates(selectedLocationIds)
      .then((res) => {
        if (!active) return;
        const rows = res.data ?? [];
        setCandidates(rows);
        setSelectedCandidateIds(rows.map((c) => c.case_id));
      })
      .catch((err) => {
        if (!active) return;
        onError(String((err as Error)?.message ?? err));
      })
      .finally(() => {
        if (active) setCandidateLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, selectedLocationIds, onError]);

  const defaultHandoverName = `${(plannedDate || today).replace(/-/g, "")}點交`;
  const resolvedHandoverName = name.trim() || defaultHandoverName;

  const handleSubmit = async () => {
    setCreating(true);
    setLocalError(null);
    try {
      await createHandover({
        name: resolvedHandoverName,
        planned_date: plannedDate,
        location_ids: selectedLocationIds,
        case_ids: selectedLocationIds.length > 0 ? selectedCandidateIds : [],
      });
      await onCreated(`已建立點交批次「${resolvedHandoverName}」`);
      onClose();
    } catch (err) {
      const msg = String((err as Error)?.message ?? err);
      setLocalError(msg);
      onError(msg);
    } finally {
      setCreating(false);
    }
  };

  const isDirty =
    Boolean(name.trim() || plannedDate || selectedLocationIds.length > 0 || confirming) &&
    !creating;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!creating}
      closeOnEscape={!creating}
      ariaLabelledBy="handover-create-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4"
    >
      {({ requestClose }) => (
        <>
          <h3 id="handover-create-title" className="text-lg font-bold tracking-tight text-ink">
            {confirming ? "確認建立點交批次" : "新增點交批次"}
          </h3>
          {localError && (
            <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
              {localError}
            </div>
          )}
      {!confirming ? (
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">點交區域（選填）</label>
            <HandoverLocationDropdown
              locations={locations}
              selectedIds={selectedLocationIds}
              onChange={setSelectedLocationIds}
            />
            <p className="text-xs text-ink-muted mt-1">
              可不選區域直接建立空批次，後續再從 Case 清單或案件明細加入；若選取區域，將帶入該區「內部結案」且未納入其他批次的候選案件。
            </p>
          </div>
          {selectedLocationIds.length > 0 && (
            <div className="max-h-36 overflow-auto rounded-2xl border border-border p-2 space-y-1">
              <div className="text-xs font-semibold">
                候選案件 {candidateLoading ? "載入中…" : `(${candidates.length})`}
              </div>
              {candidates.map((candidate) => (
                <label key={candidate.case_id} className="flex gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={selectedCandidateIds.includes(candidate.case_id)}
                    onChange={(e) =>
                      setSelectedCandidateIds((ids) =>
                        e.target.checked
                          ? [...ids, candidate.case_id]
                          : ids.filter((id) => id !== candidate.case_id),
                      )
                    }
                  />
                  <span>
                    {candidate.case_no} · {candidate.location_name} · {candidate.description}
                  </span>
                </label>
              ))}
              {!candidateLoading && candidates.length === 0 && (
                <p className="text-xs text-ink-muted">
                  選取區域目前沒有「內部結案」且尚未納入點交批次的可納入案件。
                </p>
              )}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">群組（點交批次）名稱</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`留空預設為「${defaultHandoverName}」`}
              className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">預計點交時間 *</label>
            <input
              type="date"
              required
              value={plannedDate}
              onChange={(e) => setPlannedDate(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink font-mono-num cursor-pointer transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={requestClose}
              className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!plannedDate || candidateLoading}
              onClick={() => setConfirming(true)}
              className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50"
            >
              下一步
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-ink-muted">點交批次名稱</span>
              {!name.trim() && (
                <span className="px-2 py-0.5 rounded-xl bg-primary-light text-primary text-xs font-semibold">
                  自動帶入預設名稱
                </span>
              )}
            </div>
            <div className="text-base font-bold text-ink">{resolvedHandoverName}</div>
            <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs">
              <span className="text-ink-muted">預計點交時間</span>
              <span className="font-mono-num font-semibold text-ink">{plannedDate}</span>
            </div>
            <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs gap-2">
              <span className="text-ink-muted shrink-0">點交區域</span>
              <span className={selectedLocationIds.length === 0 ? "text-ink-muted" : ""}>
                {selectedLocationIds.length === 0
                  ? "未指定"
                  : selectedLocationIds
                      .map((id) => locations.find((l) => l.id === id)?.name)
                      .filter(Boolean)
                      .join("、")}
              </span>
            </div>
            <div className="text-xs text-ink-muted">
              {selectedLocationIds.length === 0
                ? "建立後可再從 Case 清單或案件明細加入案件"
                : `已選 ${selectedCandidateIds.length} 件候選案件`}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={() => setConfirming(false)}
              className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted disabled:opacity-50"
            >
              返回修改
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={handleSubmit}
              className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50"
            >
              {creating ? "建立中..." : "確認建立"}
            </button>
          </div>
        </div>
      )}
        </>
      )}
    </Dialog>
  );
}
