import { useState } from "react";
import type { CaseDetail } from "../types";
import { ArrowLink } from "./ArrowLink";
import { CaseHandoverDropdown } from "./CaseHandoverDropdown";
import { ConfirmDialog } from "./ConfirmDialog";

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
  const nextVisibilityLabel = c.visibility === "shared" ? "內部（僅我方）" : "共享（對外可見）";

  return (
    <div className="sticky top-0 z-20 bg-surface/95 backdrop-blur-sm border border-border rounded-xl px-4 sm:px-5 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <ArrowLink
          to={isPM ? "/cases" : "/tasks"}
          direction="back"
          label={isPM ? "返回清單" : "返回我的任務"}
          iconSizeClass="text-[18px]"
        />
        <span className="text-border">|</span>
        <h1 className="text-[22px] leading-[30px] font-bold font-mono-num text-ink">{c.case_no}</h1>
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
          className={`inline-flex items-center justify-center h-7 w-7 -ml-1.5 rounded-md transition-colors ${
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
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-bg text-warning">
            卡關中 ({activeBlockersCount})
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isPM && (
          <button
            type="button"
            onClick={() => setConfirmVisibilityOpen(true)}
            disabled={busy}
            className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">
              {c.visibility === "shared" ? "public" : "lock"}
            </span>
            <span>{c.visibility === "shared" ? "共享（對外可見）" : "內部（僅我方）"}</span>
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
    </div>
  );
}
