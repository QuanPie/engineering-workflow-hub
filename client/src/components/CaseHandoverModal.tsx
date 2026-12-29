import { useEffect, useRef, type FormEvent } from "react";
import { Dialog } from "./Dialog";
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
  const initialRef = useRef({
    handoverSigner: "",
    handoverDate: "",
    handoverOnBehalf: "",
    handoverFailReason: "",
    handoverNote: "",
  });

  useEffect(() => {
    if (handoverMode) {
      initialRef.current = {
        handoverSigner,
        handoverDate,
        handoverOnBehalf,
        handoverFailReason,
        handoverNote,
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoverMode]);

  const isDirty =
    Boolean(handoverMode) &&
    !busy &&
    (handoverSigner !== initialRef.current.handoverSigner ||
      handoverDate !== initialRef.current.handoverDate ||
      handoverOnBehalf !== initialRef.current.handoverOnBehalf ||
      handoverFailReason !== initialRef.current.handoverFailReason ||
      handoverNote !== initialRef.current.handoverNote);

  return (
    <Dialog
      open={Boolean(handoverMode)}
      onClose={onClose}
      dirty={isDirty}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      ariaLabelledBy="case-handover-title"
      panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float motion-reduce:transition-none"
    >
      {({ requestClose }) => handoverMode && (
      <form
        onSubmit={onSubmit}
        className="space-y-4"
      >
        <h3 id="case-handover-title" className={`text-lg font-bold ${handoverMode === "fail" ? "text-danger" : "text-ink"}`}>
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
            <StitchSelect
              ariaLabel="簽署人"
              value={handoverSigner}
              onChange={onHandoverSignerChange}
              placeholder="選擇簽署人"
              options={handoverSigners.map((s) => ({
                value: s.signer_contact_id,
                label: `${s.name ?? "未命名"}${s.title ? `（${s.title}）` : ""}`,
              }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">點交日期 *</label>
            <input
              type="date"
              required
              value={handoverDate}
              onChange={(e) => onHandoverDateChange(e.target.value)}
              className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink font-mono-num text-base md:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">代登記備註（選填）</label>
            <input
              value={handoverOnBehalf}
              onChange={(e) => onHandoverOnBehalfChange(e.target.value)}
              className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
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
              className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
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
            disabled={busy || !handoverSigner || !handoverDate}
            className={`px-4 py-2 rounded-2xl text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50 ${
              handoverMode === "fail" ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {handoverMode === "pass" ? "確認外部結案" : "確認退回重工"}
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
