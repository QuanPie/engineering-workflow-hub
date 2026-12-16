import { useState } from "react";
import { Link } from "react-router-dom";
import type { CaseDetail } from "../types";

interface CaseHeaderBarProps {
  caseData: CaseDetail;
  isPM: boolean;
  isHardTerminal: boolean;
  activeBlockersCount: number;
  busy: boolean;
  statusLabel: Record<string, string>;
  statusStyle: Record<string, string>;
  onError: (msg: string) => void;
  onToggleVisibility: () => void;
  onOpenHandoverManager: () => void;
}

export function CaseHeaderBar({
  caseData: c,
  isPM,
  isHardTerminal,
  activeBlockersCount,
  busy,
  statusLabel,
  statusStyle,
  onError,
  onToggleVisibility,
  onOpenHandoverManager,
}: CaseHeaderBarProps) {
  const [caseNoCopied, setCaseNoCopied] = useState(false);

  return (
    <div className="sticky top-0 z-20 bg-surface/95 backdrop-blur-sm border border-border rounded-xl px-4 sm:px-5 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to={isPM ? "/cases" : "/tasks"}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          <span>{isPM ? "返回清單" : "返回我的任務"}</span>
        </Link>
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
            onClick={onToggleVisibility}
            disabled={busy}
            className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">
              {c.visibility === "shared" ? "public" : "lock"}
            </span>
            <span>{c.visibility === "shared" ? "共享（對外可見）" : "內部（僅我方）"}</span>
          </button>
        )}

        {isPM && !isHardTerminal && (
          <button
            type="button"
            onClick={onOpenHandoverManager}
            className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[16px]">inventory_2</span>
            <span>編輯點交批次</span>
          </button>
        )}
      </div>
    </div>
  );
}
