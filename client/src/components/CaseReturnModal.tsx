import { useEffect, useRef, type FormEvent } from "react";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface CaseReturnModalProps {
  open: boolean;
  caseNo: string;
  busy: boolean;
  reworkReasons: readonly string[];
  reworkReason: string;
  onReworkReasonChange: (val: string) => void;
  returnNote: string;
  onReturnNoteChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function CaseReturnModal({
  open,
  caseNo,
  busy,
  reworkReasons,
  reworkReason,
  onReworkReasonChange,
  returnNote,
  onReturnNoteChange,
  onClose,
  onSubmit,
}: CaseReturnModalProps) {
  const initialRef = useRef({ reworkReason: "", returnNote: "" });

  useEffect(() => {
    if (open) {
      initialRef.current = { reworkReason, returnNote };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const isDirty =
    open &&
    !busy &&
    (reworkReason !== initialRef.current.reworkReason ||
      returnNote !== initialRef.current.returnNote);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-return-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float motion-reduce:transition-none"
    >
      {({ requestClose }) => (
      <form onSubmit={onSubmit} className="space-y-4">
        <h3 id="case-return-title" className="text-lg font-bold text-ink">
          退回 Case <span className="font-mono-num text-primary">{caseNo}</span>
        </h3>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">退回原因類別</label>
            <StitchSelect
              ariaLabel="退回原因類別"
              value={reworkReason}
              onChange={onReworkReasonChange}
              options={reworkReasons.map((r) => ({ value: r, label: r }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">退回說明</label>
            <textarea
              rows={3}
              value={returnNote}
              onChange={(e) => onReturnNoteChange(e.target.value)}
              placeholder="請說明需重新改善或補件的具體原因..."
              className="w-full resize-y border border-border rounded-xl p-3 bg-surface text-base md:text-sm text-ink"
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
            disabled={busy}
            className="px-4 py-2 rounded-2xl bg-danger hover:opacity-90 text-white text-sm font-semibold transition-opacity active:translate-y-px disabled:opacity-50"
          >
            {busy ? "退回中..." : "確認退回"}
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
