import { useEffect, useRef, useState } from "react";
import { suggestCaseFieldsWithAi, type DuplicateCandidate } from "../api";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface CaseEditProblemModalProps {
  open: boolean;
  caseId: string;
  caseNo: string;
  canUseAi?: boolean;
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
  caseId,
  caseNo,
  canUseAi = false,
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
  const initialRef = useRef<{
    editDesc: string;
    editMethod: string;
    editRemark: string;
    editTrade: string;
    editSymptom: string;
    editCause: string;
    editReporterParty: string;
    editPriority: string;
  } | null>(null);
  const wasOpenRef = useRef(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiDups, setAiDups] = useState<DuplicateCandidate[]>([]);
  const [aiOverwriteFields, setAiOverwriteFields] = useState<string[] | null>(null);

  const runAiSuggest = async (overwrite: boolean) => {
    if (aiBusy) return;
    setAiBusy(true);
    setAiNote(null);
    setAiDups([]);
    try {
      const res = await suggestCaseFieldsWithAi({ case_id: caseId, include_photo: true });
      if ((overwrite || !editTrade) && res.trade_id && trades.includes(res.trade_id)) onEditTradeChange(res.trade_id);
      if ((overwrite || !editSymptom) && res.symptom_id && symptoms.includes(res.symptom_id)) onEditSymptomChange(res.symptom_id);
      if ((overwrite || !editMethod.trim()) && res.improvement_method_draft) onEditMethodChange(res.improvement_method_draft);
      if (res.priority) onEditPriorityChange(res.priority);
      setAiDups(res.duplicate_candidates ?? []);
      setAiNote(res.rationale ?? (overwrite ? "已覆蓋填入 AI 建議欄位，請確認後手動儲存。" : "已填入空白建議欄位，請確認後手動儲存。"));
    } catch (err) {
      setAiNote(`AI 建議無法取得：${err instanceof Error ? err.message : "未知錯誤"}`);
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiSuggest = () => {
    if (aiBusy) return;
    const filled = [
      editTrade ? "工種" : null,
      editSymptom ? "現象" : null,
      editMethod.trim() ? "改善方法" : null,
    ].filter((v): v is string => Boolean(v));
    if (filled.length > 0) {
      setAiOverwriteFields(filled);
      return;
    }
    void runAiSuggest(false);
  };

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      initialRef.current = {
        editDesc,
        editMethod,
        editRemark,
        editTrade,
        editSymptom,
        editCause,
        editReporterParty,
        editPriority,
      };
    } else if (!open) {
      initialRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, editDesc, editMethod, editRemark, editTrade, editSymptom, editCause, editReporterParty, editPriority]);

  const dirty =
    Boolean(initialRef.current) &&
    (editDesc !== initialRef.current!.editDesc ||
      editMethod !== initialRef.current!.editMethod ||
      editRemark !== initialRef.current!.editRemark ||
      editTrade !== initialRef.current!.editTrade ||
      editSymptom !== initialRef.current!.editSymptom ||
      editCause !== initialRef.current!.editCause ||
      editReporterParty !== initialRef.current!.editReporterParty ||
      editPriority !== initialRef.current!.editPriority);

  return (
    <>
    <Dialog
      open={open}
      onClose={onClose}
      closeOnEscape={!aiOverwriteFields}
      dirty={dirty && !busy}
      ariaLabelledBy="case-edit-problem-title"
      panelClassName="w-full max-w-lg bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 max-h-[85dvh] overflow-y-auto motion-reduce:transition-none"
    >
      {({ requestClose }) => (
        <>
        <div className="flex items-center justify-between gap-2">
          <h3 id="case-edit-problem-title" className="text-lg font-bold tracking-tight text-ink">編輯問題與處置說明 — <span className="font-mono-num">{caseNo}</span></h3>
          {canUseAi && (
            <button
              type="button"
              disabled={aiBusy || busy}
              aria-busy={aiBusy}
              onClick={() => void handleAiSuggest()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 hover:border-primary/70 text-primary text-xs font-semibold shrink-0 transition-colors disabled:opacity-60"
            >
              <span className={`material-symbols-outlined !text-[15px] ${aiBusy ? "animate-spin" : ""}`}>
                {aiBusy ? "progress_activity" : "auto_awesome"}
              </span>
              <span className={aiBusy ? "animate-pulse" : undefined}>{aiBusy ? "建議中..." : "AI 建議"}</span>
            </button>
          )}
        </div>
        {(aiNote || aiDups.length > 0) && (
          <div className="rounded-2xl border border-border bg-canvas px-3 py-2 text-xs space-y-1">
            {aiNote && <p className="text-ink-muted">{aiNote}</p>}
            {aiDups.length > 0 && (
              <p className="text-warning font-semibold">
                疑似重複案件：{aiDups.map((d) => `${d.case_no} (${d.score})`).join("、")}
              </p>
            )}
          </div>
        )}
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">缺失描述 *</label>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => onEditDescChange(e.target.value)}
              className="w-full resize-y border border-border rounded-xl p-2.5 bg-surface text-ink text-base md:text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">改善方法</label>
              <input
                type="text"
                value={editMethod}
                onChange={(e) => onEditMethodChange(e.target.value)}
                className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">備註</label>
              <input
                type="text"
                value={editRemark}
                onChange={(e) => onEditRemarkChange(e.target.value)}
                className="w-full h-10 border border-border rounded-xl px-3 bg-surface text-ink text-base md:text-sm"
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
            onClick={requestClose}
            className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy || !editDesc.trim()}
            onClick={onSave}
            className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50"
          >
            儲存變更
          </button>
        </div>
        </>
      )}
    </Dialog>
    <ConfirmDialog
      open={Boolean(aiOverwriteFields)}
      title="覆蓋現有欄位內容？"
      description={`以下欄位已有內容：${(aiOverwriteFields ?? []).join("、")}。重新呼叫 AI 建議會消耗 Token 並覆蓋現有內容，確定要繼續嗎？`}
      confirmLabel="呼叫 AI 並覆蓋"
      cancelLabel="取消"
      onCancel={() => setAiOverwriteFields(null)}
      onConfirm={() => {
        setAiOverwriteFields(null);
        void runAiSuggest(true);
      }}
    />
    </>
  );
}
