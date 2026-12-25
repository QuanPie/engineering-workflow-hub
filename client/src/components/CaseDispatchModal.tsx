import { useEffect, useRef, type FormEvent } from "react";
import type { AccountUser } from "../api";
import { useI18n } from "../i18n";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface ContractorOption {
  id: string;
  name: string;
}

interface CaseDispatchModalProps {
  open: boolean;
  caseNo: string;
  status: string;
  busy: boolean;
  contractors: ContractorOption[];
  contractorUsers: AccountUser[];
  trades: readonly string[];
  symptoms: readonly string[];
  assignEng: string;
  onAssignEngChange: (val: string) => void;
  assignContractor: string;
  onAssignContractorChange: (val: string) => void;
  assignContractorUser: string;
  onAssignContractorUserChange: (val: string) => void;
  assignTrade: string;
  onAssignTradeChange: (val: string) => void;
  assignSymptom: string;
  onAssignSymptomChange: (val: string) => void;
  assignDue: string;
  onAssignDueChange: (val: string) => void;
  assignPriority: string;
  onAssignPriorityChange: (val: string) => void;
  assignNote: string;
  onAssignNoteChange: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

const SHOW_CONTRACTOR_ACCOUNT_UI = false;

export function CaseDispatchModal({
  open,
  caseNo,
  status,
  busy,
  contractors,
  contractorUsers,
  trades,
  symptoms,
  assignEng,
  onAssignEngChange,
  assignContractor,
  onAssignContractorChange,
  assignContractorUser,
  onAssignContractorUserChange,
  assignTrade,
  onAssignTradeChange,
  assignSymptom,
  onAssignSymptomChange,
  assignDue,
  onAssignDueChange,
  assignPriority,
  onAssignPriorityChange,
  assignNote,
  onAssignNoteChange,
  onClose,
  onSubmit,
}: CaseDispatchModalProps) {
  const { t } = useI18n();
  const initialRef = useRef<{
    assignEng: string;
    assignContractor: string;
    assignContractorUser: string;
    assignTrade: string;
    assignSymptom: string;
    assignDue: string;
    assignPriority: string;
    assignNote: string;
  } | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      initialRef.current = {
        assignEng,
        assignContractor,
        assignContractorUser,
        assignTrade,
        assignSymptom,
        assignDue,
        assignPriority,
        assignNote,
      };
    } else if (!open) {
      initialRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, assignEng, assignContractor, assignContractorUser, assignTrade, assignSymptom, assignDue, assignPriority, assignNote]);

  const dirty =
    Boolean(initialRef.current) &&
    (assignEng !== initialRef.current!.assignEng ||
      assignContractor !== initialRef.current!.assignContractor ||
      assignContractorUser !== initialRef.current!.assignContractorUser ||
      assignTrade !== initialRef.current!.assignTrade ||
      assignSymptom !== initialRef.current!.assignSymptom ||
      assignDue !== initialRef.current!.assignDue ||
      assignPriority !== initialRef.current!.assignPriority ||
      assignNote !== initialRef.current!.assignNote);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty && !busy}
      panelClassName="w-full max-w-md bg-surface rounded-2xl shadow-lg max-h-[85dvh] flex flex-col overflow-hidden"
    >
      {({ requestClose }) => (
      <form onSubmit={onSubmit} className="flex flex-col min-h-0 flex-1">
        <div className="shrink-0 px-6 pt-6 pb-3">
          <h3 className="text-lg font-bold text-ink">
            {status === "processing"
              ? `變更派工設定 — ${caseNo}`
              : `工程主管確認簽核進入追蹤 — ${caseNo}`}
          </h3>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4 space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              負責工程師 <span className="text-danger">*</span>
            </label>
            <StitchSelect
              ariaLabel="負責工程師"
              value={assignEng}
              onChange={onAssignEngChange}
              options={[
                { value: "eng_1", label: "黃俊堅" },
                { value: "eng_2", label: "黃慶文" },
                { value: "eng_3", label: "張豪顯" },
                { value: "eng_4", label: "林志明" },
                { value: "eng_5", label: "陳冠宇" },
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              承攬商 <span className="text-danger">*</span>
            </label>
            <StitchSelect
              ariaLabel="承攬商"
              value={assignContractor}
              onChange={onAssignContractorChange}
              options={[
                { value: "", label: "未指定" },
                ...contractors.map((o) => ({ value: o.id, label: o.name })),
                ...(assignContractor &&
                !contractors.some((o) => o.id === assignContractor || o.name === assignContractor)
                  ? [{ value: assignContractor, label: assignContractor }]
                  : []),
              ]}
            />
          </div>
          {SHOW_CONTRACTOR_ACCOUNT_UI && (
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {t("case.contractorAccount")}
              </label>
              <StitchSelect
                ariaLabel={t("case.contractorAccount")}
                value={assignContractorUser}
                onChange={onAssignContractorUserChange}
                options={[
                  { value: "", label: t("case.contractorAccountNone") },
                  ...contractorUsers.map((u) => ({
                    value: u.id,
                    label: `${u.display_name ?? u.login_id} (${u.login_id})`,
                  })),
                  ...(assignContractorUser && !contractorUsers.some((u) => u.id === assignContractorUser)
                    ? [{ value: assignContractorUser, label: assignContractorUser }]
                    : []),
                ]}
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">工種分類</label>
              <StitchSelect
                ariaLabel="工種分類"
                value={assignTrade}
                onChange={onAssignTradeChange}
                options={[
                  { value: "", label: "不變更" },
                  ...trades.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">現象</label>
              <StitchSelect
                ariaLabel="現象"
                value={assignSymptom}
                onChange={onAssignSymptomChange}
                options={[
                  { value: "", label: "不變更" },
                  ...symptoms.map((s) => ({ value: s, label: s })),
                ]}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                預計改善日 <span className="text-danger">*</span>
              </label>
              <input
                type="date"
                required={status !== "processing"}
                value={assignDue}
                onChange={(e) => onAssignDueChange(e.target.value)}
                className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-base md:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">優先級</label>
              <StitchSelect
                ariaLabel="優先級"
                value={assignPriority}
                onChange={onAssignPriorityChange}
                options={[
                  { value: "urgent", label: "急" },
                  { value: "general", label: "一般" },
                  { value: "low", label: "低" },
                ]}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              {status === "processing" ? "變更說明（選填）" : "簽核意見（選填）"}
            </label>
            <input
              type="text"
              value={assignNote}
              onChange={(e) => onAssignNoteChange(e.target.value)}
              placeholder="例：確認列入本週追蹤改善"
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-base md:text-sm"
            />
          </div>
        </div>
        <div className="shrink-0 px-6 py-4 border-t border-border/60 flex justify-end gap-2">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
          >
            {busy ? "派工中..." : "確認派工"}
          </button>
        </div>
      </form>
      )}
    </Dialog>
  );
}
