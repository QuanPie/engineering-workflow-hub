import { useEffect, useMemo, useRef, useState } from "react";
import { assignHandoverEngineers, getHandoverCandidates, updateHandover } from "../../api";
import type { HandoverCandidate, HandoverSigner, HandoverSummary, LocationItem } from "../../types";
import { ConfirmDialog } from "../ConfirmDialog";
import { Dialog } from "../Dialog";
import { HandoverLocationDropdown, type OtherBatchLocationInfo } from "./HandoverLocationDropdown";

interface HandoverEditModalProps {
  handover: HandoverSummary | null;
  allHandovers: HandoverSummary[];
  locations: LocationItem[];
  signerOptions: HandoverSigner[];
  onClose: () => void;
  onUpdated: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
}

export function HandoverEditModal({
  handover,
  allHandovers,
  locations,
  signerOptions,
  onClose,
  onUpdated,
  onError,
}: HandoverEditModalProps) {
  const [editName, setEditName] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editSigners, setEditSigners] = useState<string[]>([]);
  const [editLocationIds, setEditLocationIds] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<HandoverCandidate[]>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [signerDropdownOpen, setSignerDropdownOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!handover) {
      setSignerDropdownOpen(false);
      setConfirmOpen(false);
      setCandidates([]);
      setSelectedCandidateIds([]);
      return;
    }
    setEditName(handover.name);
    setEditDate(handover.planned_date ? String(handover.planned_date).slice(0, 10) : "");
    setEditSigners(handover.assignees ?? []);
    setEditLocationIds(handover.location_ids ?? []);
    setSignerDropdownOpen(false);
    setConfirmOpen(false);
    setLocalError(null);
  }, [handover]);

  useEffect(() => {
    if (!signerDropdownOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSignerDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [signerDropdownOpen]);

  const origLocationSet = useMemo(
    () => new Set(handover?.location_ids ?? []),
    [handover],
  );

  const newlyAddedLocationIds = useMemo(
    () => editLocationIds.filter((id) => !origLocationSet.has(id)),
    [editLocationIds, origLocationSet],
  );

  useEffect(() => {
    if (!handover || newlyAddedLocationIds.length === 0) {
      setCandidates([]);
      setSelectedCandidateIds([]);
      return;
    }
    let active = true;
    setCandidateLoading(true);
    getHandoverCandidates(newlyAddedLocationIds)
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
  }, [handover, newlyAddedLocationIds, onError]);

  const lockedSelectedIds = useMemo(
    () => new Set(handover?.locked_location_ids ?? []),
    [handover],
  );

  const otherBatchMap = useMemo(() => {
    const map = new Map<string, OtherBatchLocationInfo>();
    if (!handover) return map;
    for (const h of allHandovers) {
      if (h.id === handover.id || h.status !== "planned") continue;
      const lockedSet = new Set(h.locked_location_ids ?? []);
      for (const locId of h.location_ids ?? []) {
        map.set(locId, { handoverName: h.name, hasCases: lockedSet.has(locId) });
      }
    }
    return map;
  }, [allHandovers, handover]);

  const transferTargets = useMemo(
    () =>
      newlyAddedLocationIds
        .map((id) => {
          const info = otherBatchMap.get(id);
          if (!info || info.hasCases) return null;
          const locName = locations.find((l) => l.id === id)?.name ?? id;
          return { id, locName, fromBatch: info.handoverName };
        })
        .filter((x): x is { id: string; locName: string; fromBatch: string } => x !== null),
    [newlyAddedLocationIds, otherBatchMap, locations],
  );

  const isDirty = useMemo(() => {
    if (!handover) return false;
    const origDate = handover.planned_date ? String(handover.planned_date).slice(0, 10) : "";
    const origSigners = [...(handover.assignees ?? [])].sort().join("\0");
    const nextSigners = [...editSigners].sort().join("\0");
    const origLocs = [...(handover.location_ids ?? [])].sort().join("\0");
    const nextLocs = [...editLocationIds].sort().join("\0");
    return (
      editName.trim() !== handover.name.trim() ||
      editDate !== origDate ||
      nextSigners !== origSigners ||
      nextLocs !== origLocs ||
      selectedCandidateIds.length > 0
    );
  }, [handover, editName, editDate, editSigners, editLocationIds, selectedCandidateIds]);

  const executeSave = async () => {
    if (!handover) return;
    setBusy(true);
    setLocalError(null);
    try {
      await Promise.all([
        updateHandover(handover.id, {
          name: editName.trim(),
          planned_date: editDate || null,
          location_ids: editLocationIds,
          transfer_location_ids: transferTargets.map((t) => t.id),
          add_case_ids: selectedCandidateIds.length > 0 ? selectedCandidateIds : undefined,
        }),
        assignHandoverEngineers(handover.id, editSigners),
      ]);
      onClose();
      await onUpdated(`已更新點交批次「${editName.trim()}」`);
    } catch (err) {
      const msg = String((err as Error)?.message ?? err);
      setLocalError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog
        open={handover !== null}
        onClose={onClose}
        dirty={isDirty && !busy}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabel="編輯點交批次"
        panelClassName="w-full max-w-md max-h-[88dvh] overflow-y-auto bg-surface border border-border/80 rounded-3xl p-5 sm:p-6 apple-shadow-float space-y-4"
      >
        {({ requestClose }) => (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold tracking-tight text-ink">編輯點交批次</h3>
              <button
                type="button"
                onClick={requestClose}
                aria-label="關閉"
                className="p-1 rounded-xl hover:bg-surface-muted text-ink-muted"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            {localError && (
              <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
                {localError}
              </div>
            )}

        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">批次名稱</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink mb-1">預計點交時間</label>
            <input
              type="date"
              value={editDate}
              onChange={(e) => setEditDate(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink font-mono-num cursor-pointer transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-ink">點交區域（選填）</label>
              {lockedSelectedIds.size > 0 && (
                <span className="text-xs text-ink-muted">已有案件之區域不可取消</span>
              )}
            </div>
            <HandoverLocationDropdown
              locations={locations}
              selectedIds={editLocationIds}
              onChange={setEditLocationIds}
              lockedSelectedIds={lockedSelectedIds}
              otherBatchMap={otherBatchMap}
            />
            {transferTargets.length > 0 && (
              <div className="mt-1.5 rounded-2xl border border-warning/40 bg-warning-bg/70 px-2.5 py-2 text-xs text-warning space-y-0.5">
                <div className="font-semibold">儲存後將從原預定批次改排至本批次：</div>
                {transferTargets.map((t) => (
                  <div key={t.id}>
                    • {t.locName}（原屬「{t.fromBatch}」）
                  </div>
                ))}
              </div>
            )}
          </div>

          {newlyAddedLocationIds.length > 0 && (
            <div className="max-h-36 overflow-auto rounded-2xl border border-border p-2.5 space-y-1.5 bg-surface-muted/30">
              <div className="text-xs font-semibold text-ink">
                新增區域候選案件 {candidateLoading ? "載入中…" : `(${candidates.length})`}
              </div>
              {candidates.map((candidate) => (
                <label key={candidate.case_id} className="flex items-start gap-2 text-xs text-ink cursor-pointer">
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
                    className="mt-0.5 rounded-xl border-border text-primary"
                  />
                  <span>
                    <span className="font-mono-num font-semibold">{candidate.case_no}</span> ·{" "}
                    {candidate.location_name} · {candidate.description}
                  </span>
                </label>
              ))}
              {!candidateLoading && candidates.length === 0 && (
                <p className="text-xs text-ink-muted">
                  新增區域目前沒有「內部結案」且尚未納入其他批次的候選案件。
                </p>
              )}
            </div>
          )}

          <div ref={dropdownRef} className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-ink">點交簽署人（可複選）</label>
              <span className="text-xs text-ink-muted">
                {editSigners.length === 0 ? "未指定" : `已選 ${editSigners.length} 位`}
              </span>
            </div>
            <button
              type="button"
              aria-label="點交簽署人"
              aria-expanded={signerDropdownOpen}
              onClick={() => setSignerDropdownOpen((v) => !v)}
              className="h-10 w-full px-3 rounded-2xl border border-border bg-surface text-sm text-ink flex items-center justify-between gap-2 transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            >
              <span className={`truncate ${editSigners.length === 0 ? "text-ink-muted" : "text-ink"}`}>
                {editSigners.length > 0 ? editSigners.join("、") : "未指定"}
              </span>
              <span
                className={`material-symbols-outlined text-[18px] text-ink-muted shrink-0 transition-transform duration-200 ${
                  signerDropdownOpen ? "rotate-180" : ""
                }`}
              >
                expand_more
              </span>
            </button>
            {signerDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1 z-30 max-h-56 overflow-y-auto rounded-2xl apple-material apple-hairline apple-shadow-float p-1.5 space-y-0.5">
                {(() => {
                  const optionMap = new Map<string, string>();
                  for (const s of signerOptions) {
                    const name = s.name ?? "未命名";
                    const label = s.title ? `${name}（${s.title}）` : name;
                    if (!optionMap.has(name)) optionMap.set(name, label);
                  }
                  for (const existing of editSigners) {
                    if (existing && !optionMap.has(existing)) optionMap.set(existing, existing);
                  }
                  const items = Array.from(optionMap.entries());
                  if (items.length === 0) {
                    return <div className="text-xs text-ink-muted px-2.5 py-2">尚無可選簽署人</div>;
                  }
                  return items.map(([val, label]) => {
                    const selected = editSigners.includes(val);
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          setEditSigners((prev) =>
                            prev.includes(val)
                              ? prev.filter((item) => item !== val)
                              : [...prev, val],
                          )
                        }
                        className={`w-full px-2.5 py-2 rounded-xl text-xs text-left flex items-center gap-2 transition-colors ${
                          selected
                            ? "bg-primary-light/70 text-primary font-semibold"
                            : "text-ink hover:bg-surface-muted"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px] shrink-0">
                          {selected ? "check_box" : "check_box_outline_blank"}
                        </span>
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={requestClose}
            className="h-9 px-3.5 rounded-xl border border-border text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy || candidateLoading || !editName.trim() || !isDirty}
            onClick={() => setConfirmOpen(true)}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? "儲存中..." : "儲存變更"}
          </button>
        </div>
          </>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="確認更新點交批次"
        description={
          [
            `確定要儲存點交批次「${editName.trim()}」的變更嗎？`,
            transferTargets.length > 0
              ? `將改排區域：${transferTargets.map((t) => t.locName).join("、")}。`
              : "",
            selectedCandidateIds.length > 0
              ? `並一併納入 ${selectedCandidateIds.length} 件候選案件。`
              : "",
          ]
            .filter(Boolean)
            .join("")
        }
        confirmLabel="確認儲存"
        onCancel={() => {
          setConfirmOpen(false);
          onClose();
        }}
        onConfirm={() => {
          setConfirmOpen(false);
          void executeSave();
        }}
      />
    </>
  );
}
