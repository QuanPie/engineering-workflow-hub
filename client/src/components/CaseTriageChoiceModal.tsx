import { Dialog } from "./Dialog";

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
  return (
    <Dialog
      open={open}
      onClose={onClose}
      ariaLabelledBy="case-triage-choice-title"
      panelClassName="w-full max-w-sm bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 motion-reduce:transition-none"
    >
        <h3 id="case-triage-choice-title" className="text-lg font-bold tracking-tight text-ink">選擇簽核判定 — <span className="font-mono-num">{caseNo}</span></h3>
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onApproveAssign}
            className="w-full h-11 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors active:translate-y-px"
          >
            <span className="material-symbols-outlined !text-[18px]">how_to_reg</span>
            <span>確認簽核並派工</span>
          </button>
          <button
            type="button"
            onClick={onRejectReturn}
            className="w-full h-11 px-4 rounded-2xl border border-warning/60 bg-surface hover:bg-warning-bg/50 text-warning text-sm font-semibold transition-colors"
          >
            退回補件
          </button>
          <button
            type="button"
            onClick={onMerge}
            className="w-full h-11 px-4 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold transition-colors"
          >
            判定重複
          </button>
          <button
            type="button"
            onClick={onVoid}
            className="w-full h-11 px-4 rounded-2xl border border-danger/50 bg-surface hover:bg-danger-bg/40 text-danger text-sm font-semibold transition-colors"
          >
            作廢
          </button>
        </div>
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            取消
          </button>
        </div>
    </Dialog>
  );
}
