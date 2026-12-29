import type { FormEvent } from "react";
import { Dialog } from "./Dialog";

interface CaseRejectModalProps {
  rejectMode: "return" | "void" | null;
  caseNo: string;
  busy: boolean;
  rejectReason: string;
  onRejectReasonChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function CaseRejectModal({
  rejectMode,
  caseNo,
  busy,
  rejectReason,
  onRejectReasonChange,
  onClose,
  onSubmit,
}: CaseRejectModalProps) {
  return (
    <Dialog
      open={Boolean(rejectMode)}
      onClose={onClose}
      dirty={Boolean(rejectReason.trim()) && !busy}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-reject-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float motion-reduce:transition-none"
    >
      {({ requestClose }) =>
      rejectMode && (
      <form onSubmit={onSubmit} className="space-y-4">
        <h3 id="case-reject-title" className={`text-lg font-bold ${rejectMode === "void" ? "text-danger" : "text-warning"}`}>
          {rejectMode === "void" ? `確認作廢案件 — ${caseNo}` : `退回通報補件 — ${caseNo}`}
        </h3>
        <p className="text-xs text-ink-muted">
          {rejectMode === "void"
            ? "作廢為不可逆終態：完成後本案將鎖定為唯讀，不進入工程追蹤。"
            : "退回後將通知原通報人補齊照片或資訊，補件後再由工程主管重新簽核。"}
        </p>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">
            {rejectMode === "void" ? "作廢原因 *" : "退回原因 *"}
          </label>
          <textarea
            rows={3}
            required
            value={rejectReason}
            onChange={(e) => onRejectReasonChange(e.target.value)}
            placeholder={
              rejectMode === "void"
                ? "例：誤報、非本工程契約範圍、重複誤建"
                : "例：現場照片模糊無法辨識位置，請重拍"
            }
            className="w-full resize-y border border-border rounded-xl p-3 bg-surface text-ink text-base md:text-sm focus:border-primary focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy || !rejectReason.trim()}
            className={`px-4 py-2 rounded-2xl text-white text-sm font-semibold transition-opacity active:translate-y-px disabled:opacity-50 ${
              rejectMode === "void" ? "bg-danger hover:opacity-90" : "bg-warning hover:opacity-90"
            }`}
          >
            {busy ? "處理中..." : rejectMode === "void" ? "確認作廢" : "確認退回"}
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
