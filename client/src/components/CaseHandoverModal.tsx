import type { FormEvent } from "react";
import { StitchSelect } from "./StitchSelect";

interface SignerOption {
  signer_contact_id: string;
  name: string | null;
  title: string | null;
}

interface CaseHandoverModalProps {
  handoverMode: "pass" | "fail" | null;
  caseNo: string;
  busy: boolean;
  handoverSigners: SignerOption[];
  reworkReasons: readonly string[];
  handoverSigner: string;
  onHandoverSignerChange: (val: string) => void;
  handoverDate: string;
  onHandoverDateChange: (val: string) => void;
  handoverOnBehalf: string;
  onHandoverOnBehalfChange: (val: string) => void;
  handoverFailReason: string;
  onHandoverFailReasonChange: (val: string) => void;
  handoverNote: string;
  onHandoverNoteChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

export function CaseHandoverModal({
  handoverMode,
  caseNo,
  busy,
  handoverSigners,
  reworkReasons,
  handoverSigner,
  onHandoverSignerChange,
  handoverDate,
  onHandoverDateChange,
  handoverOnBehalf,
  onHandoverOnBehalfChange,
  handoverFailReason,
  onHandoverFailReasonChange,
  handoverNote,
  onHandoverNoteChange,
  onClose,
  onSubmit,
}: CaseHandoverModalProps) {
  if (!handoverMode) return null;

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
        <h3 className={`text-lg font-bold ${handoverMode === "fail" ? "text-danger" : "text-ink"}`}>
          {handoverMode === "pass"
            ? `點交通過（外部結案）— ${caseNo}`
            : `點交未過（外部退回重工）— ${caseNo}`}
        </h3>
        <p className="text-xs text-ink-muted">
          {handoverMode === "pass"
            ? "外部結案為不可逆操作：完成後責任正式轉移，本案將鎖定為唯讀終態。"
            : "點交未過或發生二次破壞時，案件將退回「處理中」重新改善，並記錄外部 Rework。"}
        </p>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              簽署人 <span className="text-danger">*</span>
            </label>
            <select
              required
              value={handoverSigner}
              onChange={(e) => onHandoverSignerChange(e.target.value)}
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
            >
              <option value="">選擇簽署人</option>
              {handoverSigners.map((s) => (
                <option key={s.signer_contact_id} value={s.signer_contact_id}>
                  {s.name ?? "未命名"}
                  {s.title ? `（${s.title}）` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">點交日期 *</label>
            <input
              type="date"
              required
              value={handoverDate}
              onChange={(e) => onHandoverDateChange(e.target.value)}
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">代登記備註（選填）</label>
            <input
              value={handoverOnBehalf}
              onChange={(e) => onHandoverOnBehalfChange(e.target.value)}
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
            />
          </div>
          {handoverMode === "fail" && (
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">未過原因類別 *</label>
              <StitchSelect
                ariaLabel="未過原因類別"
                value={handoverFailReason}
                onChange={onHandoverFailReasonChange}
                options={reworkReasons.map((r) => ({ value: r, label: r }))}
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">點交備註（選填）</label>
            <input
              type="text"
              value={handoverNote}
              onChange={(e) => onHandoverNoteChange(e.target.value)}
              placeholder="例：現場複查確認無滲水"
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
            disabled={busy || !handoverSigner || !handoverDate}
            className={`px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${
              handoverMode === "fail" ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {handoverMode === "pass" ? "確認外部結案" : "確認退回重工"}
          </button>
        </div>
      </form>
    </div>
  );
}
