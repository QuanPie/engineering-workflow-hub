import { StitchSelect } from "./StitchSelect";

interface CaseEditProblemModalProps {
  open: boolean;
  caseNo: string;
  busy: boolean;
  trades: readonly string[];
  symptoms: readonly string[];
  causes: readonly string[];
  editDesc: string;
  onEditDescChange: (val: string) => void;
  editMethod: string;
  onEditMethodChange: (val: string) => void;
  editRemark: string;
  onEditRemarkChange: (val: string) => void;
  editTrade: string;
  onEditTradeChange: (val: string) => void;
  editSymptom: string;
  onEditSymptomChange: (val: string) => void;
  editCause: string;
  onEditCauseChange: (val: string) => void;
  editReporterParty: string;
  onEditReporterPartyChange: (val: string) => void;
  editPriority: string;
  onEditPriorityChange: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export function CaseEditProblemModal({
  open,
  caseNo,
  busy,
  trades,
  symptoms,
  causes,
  editDesc,
  onEditDescChange,
  editMethod,
  onEditMethodChange,
  editRemark,
  onEditRemarkChange,
  editTrade,
  onEditTradeChange,
  editSymptom,
  onEditSymptomChange,
  editCause,
  onEditCauseChange,
  editReporterParty,
  onEditReporterPartyChange,
  editPriority,
  onEditPriorityChange,
  onClose,
  onSave,
}: CaseEditProblemModalProps) {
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
        className="w-full max-w-lg bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <h3 className="text-lg font-bold text-ink">編輯問題與處置說明 — {caseNo}</h3>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">缺失描述 *</label>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => onEditDescChange(e.target.value)}
              className="w-full border border-border rounded-lg p-2.5 bg-surface text-ink text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">改善方法</label>
              <input
                type="text"
                value={editMethod}
                onChange={(e) => onEditMethodChange(e.target.value)}
                className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">備註</label>
              <input
                type="text"
                value={editRemark}
                onChange={(e) => onEditRemarkChange(e.target.value)}
                className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">工種</label>
              <StitchSelect
                ariaLabel="工種"
                value={editTrade}
                onChange={onEditTradeChange}
                options={[
                  { value: "", label: "未指定" },
                  ...trades.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">現象</label>
              <StitchSelect
                ariaLabel="現象"
                value={editSymptom}
                onChange={onEditSymptomChange}
                options={[
                  { value: "", label: "未指定" },
                  ...symptoms.map((s) => ({ value: s, label: s })),
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">原因</label>
              <StitchSelect
                ariaLabel="原因"
                value={editCause}
                onChange={onEditCauseChange}
                options={[
                  { value: "", label: "未指定" },
                  ...causes.map((cause) => ({ value: cause, label: cause })),
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">提出方</label>
              <StitchSelect
                ariaLabel="提出方"
                value={editReporterParty}
                onChange={onEditReporterPartyChange}
                options={[
                  { value: "我方", label: "我方" },
                  { value: "乙方", label: "乙方" },
                  { value: "甲方", label: "甲方" },
                  { value: "監造", label: "監造" },
                  { value: "平行包", label: "平行包" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">優先級</label>
              <StitchSelect
                ariaLabel="優先級"
                value={editPriority}
                onChange={onEditPriorityChange}
                options={[
                  { value: "urgent", label: "急" },
                  { value: "general", label: "一般" },
                  { value: "low", label: "低" },
                ]}
              />
            </div>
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
            type="button"
            disabled={busy || !editDesc.trim()}
            onClick={onSave}
            className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
          >
            儲存變更
          </button>
        </div>
      </div>
    </div>
  );
}
