import { useEffect, useState } from "react";
import { addHandoverCases, listHandovers, removeHandoverCase } from "../api";
import type { HandoverSummary } from "../types";
import { ArrowLink } from "./ArrowLink";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

const NONE_VALUE = "";

interface CaseHandoverDropdownProps {
  caseId: string;
  activeHandoverId: string | null | undefined;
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
        const addRes = await addHandoverCases(selectedId, [caseId]);
        const rej = addRes.data.rejected?.[0];
        if (rej) {
          onError(`無法加入：${rej.reason}`);
          await onReload();
          return;
        }
        onMessage(`已更新點交批次為「${labelOf(selectedId)}」`);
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
        className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5 transition-colors"
      >
        <span className="material-symbols-outlined text-[16px]">inventory_2</span>
        <span>編輯點交批次</span>
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel="編輯點交批次"
        panelClassName="w-full max-w-sm bg-white/95 backdrop-blur-md rounded-2xl p-5 shadow-2xl space-y-4"
      >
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
            onClick={() => setOpen(false)}
            className="h-9 px-3.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink disabled:opacity-50"
          >
            退出
          </button>
          <button
            type="button"
            disabled={busy || isHardTerminal || loading || !isDirty}
            onClick={() => setConfirmOpen(true)}
            className="h-9 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? "更新中..." : "更新"}
          </button>
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        title="確認更新點交批次"
        description={
          selectedId
            ? initialId
              ? `確定要將本案從「${labelOf(initialId)}」改至「${labelOf(selectedId)}」嗎？`
              : `確定要將本案加入「${labelOf(selectedId)}」嗎？`
            : `確定要將本案從「${labelOf(initialId)}」移出嗎？`
        }
        confirmLabel="確認更新"
        onCancel={() => {
          setConfirmOpen(false);
          setOpen(false);
        }}
        onConfirm={() => {
          setConfirmOpen(false);
          void executeUpdate();
        }}
      />
    </>
  );
}
