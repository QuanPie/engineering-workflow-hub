import { useState } from "react";
import { correctHandoverCase, getRole } from "../api";
import type { CaseDetail } from "../types";
import { ArrowLink } from "./ArrowLink";
import { CaseHandoverDropdown } from "./CaseHandoverDropdown";
import { CasePdfExportModal } from "./CasePdfExportModal";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { useI18n } from "../i18n";

interface CaseHeaderBarProps {
  caseData: CaseDetail;
  isPM: boolean;
  isHardTerminal: boolean;
  activeBlockersCount: number;
  busy: boolean;
  statusLabel: Record<string, string>;
  statusStyle: Record<string, string>;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string | null) => void;
  onMessage: (msg: string) => void;
  onReload: () => Promise<void> | void;
  onToggleVisibility: () => void;
}

export function CaseHeaderBar({
  caseData: c,
  isPM,
  isHardTerminal,
  activeBlockersCount,
  busy,
  statusLabel,
  statusStyle,
  onBusyChange,
  onError,
  onMessage,
  onReload,
  onToggleVisibility,
}: CaseHeaderBarProps) {
  const [caseNoCopied, setCaseNoCopied] = useState(false);
  const [confirmVisibilityOpen, setConfirmVisibilityOpen] = useState(false);
  const [correctOpen, setCorrectOpen] = useState(false);
  const [correctReason, setCorrectReason] = useState("");
  const [pdfOpen, setPdfOpen] = useState(false);
  const { t } = useI18n();
  const isAdmin = getRole() === "admin";
  const nextVisibilityLabel = c.visibility === "shared" ? "內部（僅我方）" : "共享（對外可見）";

  return (
    <div className="sticky top-0 z-20 apple-material apple-hairline apple-shadow-card rounded-3xl px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <ArrowLink
          to={isPM ? "/cases" : "/tasks"}
          direction="back"
          label={isPM ? "返回清單" : "返回我的任務"}
          iconSizeClass="text-[18px]"
        />
        <span className="text-border">|</span>
        <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] font-mono-num text-ink">{c.case_no}</h1>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(c.case_no);
              setCaseNoCopied(true);
              window.setTimeout(() => setCaseNoCopied(false), 1500);
            } catch {
              onError("複製失敗，請手動複製案號");
            }
          }}
          title={caseNoCopied ? "已複製" : "複製案號"}
          aria-label="複製案號"
          className={`inline-flex items-center justify-center h-7 w-7 -ml-1.5 rounded-xl transition-colors ${
            caseNoCopied
              ? "text-success bg-success-bg"
              : "text-ink-muted hover:text-primary hover:bg-surface-muted"
          }`}
        >
          <span className="material-symbols-outlined !text-[16px]">
            {caseNoCopied ? "check" : "content_copy"}
          </span>
        </button>
        <span
          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
            statusStyle[c.status] ?? "bg-surface-muted text-ink-muted"
          }`}
        >
          {statusLabel[c.status] ?? c.status}
        </span>
        {c.is_emergency ? (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-bg text-danger">
            緊急
          </span>
        ) : null}
        {activeBlockersCount > 0 && (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold font-mono-num bg-warning-bg text-warning">
            卡關中 ({activeBlockersCount})
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPdfOpen(true)}
          disabled={busy}
          className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink flex items-center gap-1.5 transition-colors"
        >
          <span className="material-symbols-outlined text-[16px] text-primary">picture_as_pdf</span>
          <span>{t("pdf.exportBtn")}</span>
        </button>

        {isPM && (
          <button
            type="button"
            onClick={() => setConfirmVisibilityOpen(true)}
            disabled={busy}
            className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">
              {c.visibility === "shared" ? "public" : "lock"}
            </span>
            <span>{c.visibility === "shared" ? "共享（對外可見）" : "內部（僅我方）"}</span>
          </button>
        )}

        {isAdmin && c.status === "externally_closed" && c.completed_handover_id && (
          <button
            type="button"
            onClick={() => {
              setCorrectReason("");
              setCorrectOpen(true);
            }}
            disabled={busy}
            className="h-9 px-3 rounded-xl border border-warning/40 bg-warning-bg text-warning hover:bg-warning/15 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">undo</span>
            <span>更正點交</span>
          </button>
        )}

        {isPM && !isHardTerminal && (() => {
          const primaryLoc = c.locations?.find((l) => l.is_primary) ?? c.locations?.[0];
          return (
            <CaseHandoverDropdown
              caseId={c.id}
              activeHandoverId={c.active_handover_id}
              primaryLocationId={primaryLoc?.location_id ?? null}
              primaryLocationName={primaryLoc?.location_name ?? c.primary_location_name ?? null}
              isHardTerminal={isHardTerminal}
              busy={busy}
              onBusyChange={onBusyChange}
              onError={onError}
              onMessage={onMessage}
              onReload={onReload}
            />
          );
        })()}
      </div>

      <CasePdfExportModal
        open={pdfOpen}
        caseId={c.id}
        caseNo={c.case_no}
        defaultMode={
          c.status === "internally_closed" || c.status === "externally_closed"
            ? "closure"
            : "progress"
        }
        onClose={() => setPdfOpen(false)}
        onSuccess={onMessage}
        onError={(msg) => onError(msg)}
      />

      <ConfirmDialog
        open={confirmVisibilityOpen}
        title="確認切換可見範圍"
        description={
          c.visibility === "shared"
            ? `確定要將案件「${c.case_no}」改為「${nextVisibilityLabel}」嗎？對外／第三方人員將無法檢視此案件。`
            : `確定要將案件「${c.case_no}」改為「${nextVisibilityLabel}」嗎？對外／第三方人員將可檢視此案件。`
        }
        confirmLabel={`切換為${nextVisibilityLabel}`}
        onCancel={() => setConfirmVisibilityOpen(false)}
        onConfirm={() => {
          setConfirmVisibilityOpen(false);
          onToggleVisibility();
        }}
      />

      <Dialog
        open={correctOpen}
        onClose={() => setCorrectOpen(false)}
        dirty={Boolean(correctReason.trim()) && !busy}
        closeOnBackdropClick={!busy}
        closeOnEscape={!busy}
        ariaLabelledBy="case-correct-handover-title"
        panelClassName="bg-surface border border-border/80 rounded-3xl max-w-md w-full p-5 apple-shadow-float motion-reduce:transition-none"
      >
        {({ requestClose }) => (
          <>
            <h3 id="case-correct-handover-title" className="text-base font-bold text-ink mb-3">更正已完成點交</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!c.completed_handover_id) return;
                const trimmed = correctReason.trim();
                if (!trimmed) {
                  onError("請填寫更正原因");
                  return;
                }
                onBusyChange(true);
                onError(null);
                try {
                  await correctHandoverCase(c.completed_handover_id, c.id, trimmed);
                  setCorrectOpen(false);
                  onMessage("已更正點交紀錄並將案件退回「內部結案」");
                  await onReload();
                } catch (err) {
                  onError(err instanceof Error ? err.message : "更正點交失敗");
                } finally {
                  onBusyChange(false);
                }
              }}
              className="space-y-4"
            >
              <p className="text-xs text-ink-muted leading-relaxed">
                此操作將保留原始點交紀錄，並新增一筆更正紀錄，將案件 <span className="font-mono-num font-semibold text-ink">{c.case_no}</span> 退回「內部結案（待外部點交）」。
              </p>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  更正原因 <span className="text-danger">*</span>
                </label>
                <textarea
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="請說明更正原因（必填）"
                  className="w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-base md:text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={busy}
                  className="h-9 px-3 rounded-xl border border-border text-xs font-medium text-ink-muted hover:bg-surface-muted disabled:opacity-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busy || !correctReason.trim()}
                  className="h-9 px-4 rounded-xl bg-warning text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-[opacity,transform] apple-ease active:scale-[0.98]"
                >
                  {busy ? "處理中..." : "確認更正退回"}
                </button>
              </div>
            </form>
          </>
        )}
      </Dialog>
    </div>
  );
}
