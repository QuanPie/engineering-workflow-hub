import { useEffect, useRef } from "react";
import type { AccountUser } from "../api";
import { useI18n } from "../i18n";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";

interface ContractorOption {
  id: string;
  name: string;
  contact_name?: string | null;
  contact_phone?: string | null;
}

interface CaseEditProcessingModalProps {
  open: boolean;
  caseNo: string;
  busy: boolean;
  isPM: boolean;
  contractors: ContractorOption[];
  contractorUsers: AccountUser[];
  editEngineerId: string;
  onEditEngineerIdChange: (val: string) => void;
  editContractorPartyId: string;
  onEditContractorPartyIdChange: (val: string) => void;
  editContractorContactId: string;
  onEditContractorContactIdChange: (val: string) => void;
  editContractorUserId: string;
  onEditContractorUserIdChange: (val: string) => void;
  editDueDate: string;
  onEditDueDateChange: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

const SHOW_CONTRACTOR_ACCOUNT_UI = false;

export function CaseEditProcessingModal({
  open,
  caseNo,
  busy,
  isPM,
  contractors,
  contractorUsers,
  editEngineerId,
  onEditEngineerIdChange,
  editContractorPartyId,
  onEditContractorPartyIdChange,
  editContractorContactId,
  onEditContractorContactIdChange,
  editContractorUserId,
  onEditContractorUserIdChange,
  editDueDate,
  onEditDueDateChange,
  onClose,
  onSave,
}: CaseEditProcessingModalProps) {
  const { t } = useI18n();
  const initialRef = useRef<{
    editEngineerId: string;
    editContractorPartyId: string;
    editContractorContactId: string;
    editContractorUserId: string;
    editDueDate: string;
  } | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      initialRef.current = {
        editEngineerId,
        editContractorPartyId,
        editContractorContactId,
        editContractorUserId,
        editDueDate,
      };
    } else if (!open) {
      initialRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, editEngineerId, editContractorPartyId, editContractorContactId, editContractorUserId, editDueDate]);

  const dirty =
    Boolean(initialRef.current) &&
    (editEngineerId !== initialRef.current!.editEngineerId ||
      editContractorPartyId !== initialRef.current!.editContractorPartyId ||
      editContractorContactId !== initialRef.current!.editContractorContactId ||
      editContractorUserId !== initialRef.current!.editContractorUserId ||
      editDueDate !== initialRef.current!.editDueDate);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty && !busy}
      ariaLabelledBy="case-edit-processing-title"
      panelClassName="w-full max-w-lg bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4 max-h-[85dvh] overflow-y-auto motion-reduce:transition-none"
    >
      {({ requestClose }) => (
        <>
        <div className="flex items-center justify-between">
          <h3 id="case-edit-processing-title" className="text-lg font-bold tracking-tight text-ink">編輯處理資訊 — <span className="font-mono-num">{caseNo}</span></h3>
          <button
            type="button"
            onClick={requestClose}
            aria-label="關閉"
            className="p-1 rounded-xl hover:bg-surface-muted text-ink-muted"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              負責工程師{!isPM && <span className="ml-1 text-ink-muted font-normal">（僅管理層可調整）</span>}
            </label>
            <StitchSelect
              ariaLabel="負責工程師"
              value={editEngineerId}
              onChange={onEditEngineerIdChange}
              disabled={!isPM}
              options={[
                { value: "", label: "未指派" },
                { value: "eng_1", label: "黃俊堅" },
                { value: "eng_2", label: "黃慶文" },
                { value: "eng_3", label: "張豪顯" },
                { value: "eng_4", label: "林志明" },
                { value: "eng_5", label: "陳冠宇" },
                ...(editEngineerId &&
                !["eng_1", "eng_2", "eng_3", "eng_4", "eng_5"].includes(editEngineerId)
                  ? [{ value: editEngineerId, label: editEngineerId }]
                  : []),
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">承攬商</label>
            <StitchSelect
              ariaLabel="承攬商"
              value={editContractorPartyId}
              onChange={(nextId) => {
                onEditContractorPartyIdChange(nextId);
                const matched = contractors.find((o) => o.id === nextId || o.name === nextId);
                if (!nextId) {
                  onEditContractorContactIdChange("");
                } else if (matched) {
                  const contactParts = [
                    matched.contact_name?.trim(),
                    matched.contact_phone?.trim(),
                  ].filter(Boolean);
                  onEditContractorContactIdChange(contactParts.join(" / "));
                }
              }}
              options={[
                { value: "", label: "未指定" },
                ...contractors.map((o) => ({ value: o.id, label: o.name })),
                ...(editContractorPartyId &&
                !contractors.some((o) => o.id === editContractorPartyId || o.name === editContractorPartyId)
                  ? [{ value: editContractorPartyId, label: editContractorPartyId }]
                  : []),
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">承攬負責人 / 聯繫方式</label>
            <input
              value={editContractorContactId}
              onChange={(e) => onEditContractorContactIdChange(e.target.value)}
              placeholder="承攬負責人姓名或電話"
              className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>
          {SHOW_CONTRACTOR_ACCOUNT_UI && isPM && (
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">{t("case.contractorAccount")}</label>
              <StitchSelect
                ariaLabel={t("case.contractorAccount")}
                value={editContractorUserId}
                onChange={onEditContractorUserIdChange}
                options={[
                  { value: "", label: t("case.contractorAccountNone") },
                  ...contractorUsers.map((u) => ({
                    value: u.id,
                    label: `${u.display_name ?? u.login_id} (${u.login_id})`,
                  })),
                  ...(editContractorUserId && !contractorUsers.some((u) => u.id === editContractorUserId)
                    ? [{ value: editContractorUserId, label: editContractorUserId }]
                    : []),
                ]}
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">預計改善日</label>
            <input
              type="date"
              value={editDueDate}
              onChange={(e) => onEditDueDateChange(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm text-ink font-mono-num transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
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
            type="button"
            disabled={busy}
            onClick={onSave}
            className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors active:translate-y-px disabled:opacity-50"
          >
            儲存變更
          </button>
        </div>
        </>
      )}
    </Dialog>
  );
}
