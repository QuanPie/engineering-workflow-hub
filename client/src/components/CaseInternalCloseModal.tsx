import { useEffect, useRef, type FormEvent } from "react";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface CaseInternalCloseModalProps {
  open: boolean;
  caseNo: string;
  reporterPartyId?: string | null;
  busy: boolean;
  causes: readonly string[];
  closeCause: string;
  onCloseCauseChange: (val: string) => void;
  closeReason: string;
  onCloseReasonChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function CaseInternalCloseModal({
  open,
  caseNo,
  reporterPartyId,
  busy,
  causes,
  closeCause,
  onCloseCauseChange,
  closeReason,
  onCloseReasonChange,
  onClose,
  onSubmit,
}: CaseInternalCloseModalProps) {
  const initialRef = useRef({ closeCause: "", closeReason: "" });

  useEffect(() => {
    if (open) {
      initialRef.current = { closeCause, closeReason };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const isDirty =
    open &&
    !busy &&
    (closeCause !== initialRef.current.closeCause ||
      closeReason !== initialRef.current.closeReason);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-internal-close-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float motion-reduce:transition-none"
    >
      {({ requestClose }) => (
      <form onSubmit={onSubmit} className="space-y-4">
        <h3 id="case-internal-close-title" className="text-lg font-bold tracking-tight text-ink">確認內部結案 — <span className="font-mono-num">{caseNo}</span></h3>
        <p className="text-xs text-ink-muted">
          依規格 v0.4，內部結案必填「原因分類（cause_id）」。
          {reporterPartyId === "我方" || !reporterPartyId
            ? "提出方為我方，內部結案後即為唯讀終態。"
            : "完成後案件將進入待外部點交狀態。"}
        </p>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              原因分類（cause_id） <span className="text-danger">*</span>
            </label>
            <StitchSelect
              ariaLabel="原因分類"
              value={closeCause}
              onChange={onCloseCauseChange}
              options={causes.map((cause) => ({ value: cause, label: cause }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">結案說明（選填）</label>
            <input
              type="text"
              value={closeReason}
              onChange={(e) => onCloseReasonChange(e.target.value)}
              placeholder="例：現場複驗合格"
              className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy || !closeCause}
            className="px-4 py-2 rounded-2xl bg-success hover:opacity-90 text-white text-sm font-semibold transition-opacity active:translate-y-px disabled:opacity-50"
          >
            確認內部結案
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
