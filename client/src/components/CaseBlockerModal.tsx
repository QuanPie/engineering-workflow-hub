import { useEffect, useRef, type FormEvent } from "react";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface CaseBlockerModalProps {
  open: boolean;
  caseNo: string;
  busy: boolean;
  blockerReasons: readonly string[];
  blockerReason: string;
  onBlockerReasonChange: (val: string) => void;
  blockerDate: string;
  onBlockerDateChange: (val: string) => void;
  blockerNote: string;
  onBlockerNoteChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function CaseBlockerModal({
  open,
  caseNo,
  busy,
  blockerReasons,
  blockerReason,
  onBlockerReasonChange,
  blockerDate,
  onBlockerDateChange,
  blockerNote,
  onBlockerNoteChange,
  onClose,
  onSubmit,
}: CaseBlockerModalProps) {
  const initialRef = useRef({
    blockerReason: "",
    blockerDate: "",
    blockerNote: "",
  });

  useEffect(() => {
    if (open) {
      initialRef.current = { blockerReason, blockerDate, blockerNote };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const isDirty =
    open &&
    !busy &&
    (blockerReason !== initialRef.current.blockerReason ||
      blockerDate !== initialRef.current.blockerDate ||
      blockerNote !== initialRef.current.blockerNote);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-blocker-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float motion-reduce:transition-none"
    >
      {({ requestClose }) => (
      <form onSubmit={onSubmit} className="space-y-4">
        <h3 id="case-blocker-title" className="text-lg font-bold tracking-tight text-ink">登記卡關 — <span className="font-mono-num">{caseNo}</span></h3>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">卡關原因</label>
            <StitchSelect
              ariaLabel="卡關原因"
              value={blockerReason}
              onChange={onBlockerReasonChange}
              options={blockerReasons.map((r) => ({ value: r, label: r }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">預計可開始日 *</label>
            <input
              type="date"
              required
              value={blockerDate}
              onChange={(e) => onBlockerDateChange(e.target.value)}
              className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink font-mono-num text-base md:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">補充說明</label>
            <textarea
              rows={2}
              value={blockerNote}
              onChange={(e) => onBlockerNoteChange(e.target.value)}
              placeholder="說明卡關狀況..."
              className="w-full resize-y border border-border rounded-xl p-3 bg-surface text-ink text-base md:text-sm field-sizing-content min-h-[4.5rem]"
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
            className="px-4 py-2 rounded-2xl bg-warning hover:opacity-90 text-white text-sm font-semibold transition-opacity active:translate-y-px disabled:opacity-50"
          >
            確認登記
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
