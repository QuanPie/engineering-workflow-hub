import type { FormEvent } from "react";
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
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <h3 className="text-lg font-bold text-ink">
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
              className="w-full border border-border rounded-lg p-3 bg-surface text-ink"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-danger hover:opacity-90 text-white text-sm font-semibold"
          >
            確認退回
          </button>
        </div>
      </form>
    </div>
  );
}
