interface CaseTriageChoiceModalProps {
  open: boolean;
  caseNo: string;
  onClose: () => void;
  onApproveAssign: () => void;
  onRejectReturn: () => void;
  onMerge: () => void;
  onVoid: () => void;
}

export function CaseTriageChoiceModal({
  open,
  caseNo,
  onClose,
  onApproveAssign,
  onRejectReturn,
  onMerge,
  onVoid,
}: CaseTriageChoiceModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <h3 className="text-lg font-bold text-ink">選擇簽核判定 — {caseNo}</h3>
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onApproveAssign}
            className="w-full h-11 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined !text-[18px]">how_to_reg</span>
            <span>確認簽核並派工</span>
          </button>
          <button
            type="button"
            onClick={onRejectReturn}
            className="w-full h-11 px-4 rounded-lg border border-warning/60 bg-surface hover:bg-warning-bg/50 text-warning text-sm font-semibold"
          >
            退回補件
          </button>
          <button
            type="button"
            onClick={onMerge}
            className="w-full h-11 px-4 rounded-lg border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold"
          >
            判定重複
          </button>
          <button
            type="button"
            onClick={onVoid}
            className="w-full h-11 px-4 rounded-lg border border-danger/50 bg-surface hover:bg-danger-bg/40 text-danger text-sm font-semibold"
          >
            作廢
          </button>
        </div>
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
