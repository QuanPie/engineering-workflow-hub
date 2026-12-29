import { useEffect, useMemo, useState } from "react";
import { addHandoverCases, listHandovers, removeHandoverCase } from "../api";
import type { HandoverSummary } from "../types";
import { ArrowLink } from "./ArrowLink";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

const NONE_VALUE = "";

interface CaseHandoverDropdownProps {
  caseId: string;
  activeHandoverId: string | null | undefined;
  primaryLocationId: string | null;
  primaryLocationName: string | null;
  isHardTerminal: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (err: string | null) => void;
  onMessage: (msg: string) => void;
  onReload: () => Promise<void> | void;
}

export function CaseHandoverDropdown({
  caseId,
  activeHandoverId,
  primaryLocationId,
  primaryLocationName,
  isHardTerminal,
  busy,
  onBusyChange,
  onError,
  onMessage,
  onReload,
}: CaseHandoverDropdownProps) {
  const initialId = activeHandoverId ?? NONE_VALUE;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [handovers, setHandovers] = useState<HandoverSummary[]>([]);
  const [selectedId, setSelectedId] = useState(initialId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [includeLocation, setIncludeLocation] = useState(true);

  useEffect(() => {
    if (!open) {
      setConfirmOpen(false);
      return;
    }
    setSelectedId(activeHandoverId ?? NONE_VALUE);
    let active = true;
    setLoading(true);
    listHandovers()
      .then((r) => {
        if (!active) return;
        setHandovers(r.data ?? []);
      })
      .catch((err) => {
        if (!active) return;
        onError(String((err as Error)?.message ?? err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, activeHandoverId, onError]);

  const plannedHandovers = handovers.filter((h) => h.status === "planned");
  const isDirty = selectedId !== initialId;
  const targetHandover = useMemo(
    () => (selectedId ? handovers.find((h) => h.id === selectedId) : undefined),
    [handovers, selectedId],
  );

  const locationConflict = useMemo(() => {
    if (!selectedId || !primaryLocationId || !targetHandover) return null;
    if ((targetHandover.location_ids ?? []).includes(primaryLocationId)) return null;
    for (const h of plannedHandovers) {
      if (h.id === selectedId) continue;
      if ((h.location_ids ?? []).includes(primaryLocationId)) {
        const hasCases = (h.locked_location_ids ?? []).includes(primaryLocationId);
        return { kind: hasCases ? ("blocked" as const) : ("transferable" as const), batchName: h.name };
      }
    }
    return { kind: "free" as const, batchName: null };
  }, [selectedId, primaryLocationId, targetHandover, plannedHandovers]);

  const openConfirm = () => {
    setIncludeLocation(locationConflict?.kind === "free");
    setConfirmOpen(true);
  };

  const labelOf = (id: string) => {
    if (!id) return "未指定批次（無）";
    return handovers.find((h) => h.id === id)?.name ?? id;
  };

  const executeUpdate = async () => {
    if (!isDirty) return;
    onBusyChange(true);
    onError(null);
    try {
      if (initialId) {
        await removeHandoverCase(initialId, caseId);
      }
      if (selectedId) {
        const shouldAddLoc =
          Boolean(primaryLocationId) &&
          includeLocation &&
          (locationConflict?.kind === "free" || locationConflict?.kind === "transferable");
        const addRes = await addHandoverCases(
          selectedId,
          [caseId],
          shouldAddLoc && primaryLocationId
            ? {
                add_location_ids: [primaryLocationId],
                transfer_location_ids:
                  locationConflict?.kind === "transferable" ? [primaryLocationId] : undefined,
              }
            : undefined,
        );
        const rej = addRes.data.rejected?.[0];
        if (rej) {
          onError(`無法加入：${rej.reason}`);
          await onReload();
          return;
        }
        onMessage(
          shouldAddLoc && primaryLocationName
            ? `已更新點交批次為「${labelOf(selectedId)}」，並納入區域「${primaryLocationName}」`
            : `已更新點交批次為「${labelOf(selectedId)}」`,
        );
      } else {
        onMessage(`已將本案從「${labelOf(initialId)}」移出`);
      }
      setOpen(false);
      await onReload();
    } catch (err) {
      onError(String((err as Error)?.message ?? err));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5 transition-colors"
      >
        <span className="material-symbols-outlined text-[16px]">inventory_2</span>
        <span>編輯點交批次</span>
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        dirty={isDirty && !busy}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabel="編輯點交批次"
        panelClassName="w-full max-w-sm bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-float space-y-4 motion-reduce:transition-none"
      >
        {({ requestClose }) => (
          <>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">編輯點交批次</h3>
          <ArrowLink
            to="/handovers"
            onClick={() => setOpen(false)}
            direction="forward"
            label="管理批次"
            className="text-xs font-semibold text-primary"
            iconSizeClass="text-[14px]"
          />
        </div>

        {loading ? (
          <div className="py-4 text-center text-sm text-ink-muted">載入中…</div>
        ) : (
          <StitchSelect
            ariaLabel="選擇點交批次"
            placeholder="請選擇點交批次…"
            value={selectedId}
            onChange={setSelectedId}
            options={[
              { value: NONE_VALUE, label: "未指定批次（無）" },
              ...plannedHandovers.map((h) => {
                const date = h.planned_date ? String(h.planned_date).slice(0, 10) : "未指定";
                return {
                  value: h.id,
                  label: `${h.name} (${date})`,
                };
              }),
            ]}
          />
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={requestClose}
            className="h-9 px-3.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink disabled:opacity-50"
          >
            退出
          </button>
          <button
            type="button"
            disabled={busy || isHardTerminal || loading || !isDirty}
            onClick={openConfirm}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors active:translate-y-px disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? "更新中..." : "更新"}
          </button>
        </div>
          </>
        )}
      </Dialog>

      <Dialog
        open={confirmOpen}
        onClose={() => {
          if (busy) return;
          setConfirmOpen(false);
          setOpen(false);
        }}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabel="確認更新點交批次"
        panelClassName="w-full max-w-sm bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-float space-y-4 motion-reduce:transition-none"
      >
        <h3 className="text-base font-bold text-ink">確認更新點交批次</h3>
        <p className="text-sm text-ink-muted">
          {selectedId
            ? initialId
              ? `確定要將本案從「${labelOf(initialId)}」改至「${labelOf(selectedId)}」嗎？`
              : `確定要將本案加入「${labelOf(selectedId)}」嗎？`
            : `確定要將本案從「${labelOf(initialId)}」移出嗎？`}
        </p>

        {selectedId && primaryLocationId && locationConflict && (
          <div className="rounded-2xl border border-border bg-surface-muted/40 p-3 space-y-1.5 text-xs">
            {locationConflict.kind === "blocked" ? (
              <div className="text-warning">
                區域「{primaryLocationName ?? primaryLocationId}」已在「{locationConflict.batchName}」且有案件，將僅加入本案而不變更區域。
              </div>
            ) : (
              <label className="flex items-start gap-2 cursor-pointer text-ink">
                <input
                  type="checkbox"
                  checked={includeLocation}
                  onChange={(e) => setIncludeLocation(e.target.checked)}
                  className="mt-0.5 rounded-xl border-border text-primary"
                />
                <span>
                  {locationConflict.kind === "transferable"
                    ? `同時將區域「${primaryLocationName ?? primaryLocationId}」從「${locationConflict.batchName}」改排並加入此點交批次`
                    : `同時將區域「${primaryLocationName ?? primaryLocationId}」加入此點交批次`}
                </span>
              </label>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setConfirmOpen(false);
              setOpen(false);
            }}
            className="h-9 px-3.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setConfirmOpen(false);
              void executeUpdate();
            }}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors active:translate-y-px disabled:opacity-50"
          >
            確認更新
          </button>
        </div>
      </Dialog>
    </>
  );
}
