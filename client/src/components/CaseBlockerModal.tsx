import type { FormEvent } from "react";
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
        <h3 className="text-lg font-bold text-ink">登記卡關 — {caseNo}</h3>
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
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">補充說明</label>
            <textarea
              rows={2}
              value={blockerNote}
              onChange={(e) => onBlockerNoteChange(e.target.value)}
              placeholder="說明卡關狀況..."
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
            className="px-4 py-2 rounded-lg bg-warning text-white text-sm font-semibold"
          >
            確認登記
          </button>
        </div>
      </form>
    </div>
  );
}
