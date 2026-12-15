import type { FormEvent } from "react";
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
        <h3 className="text-lg font-bold text-ink">確認內部結案 — {caseNo}</h3>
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
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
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
            disabled={busy || !closeCause}
            className="px-4 py-2 rounded-lg bg-success hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50"
          >
            確認內部結案
          </button>
        </div>
      </form>
    </div>
  );
}
