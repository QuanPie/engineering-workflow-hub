import type { ReactNode } from "react";
import type { CaseBlockerItem, CaseDetail } from "../types";

interface CaseMobileActionBarProps {
  caseData: CaseDetail;
  isPM: boolean;
  canEditFieldWork: boolean;
  isTerminal: boolean;
  isInternalSelfClose: boolean;
  activeBlockers: CaseBlockerItem[];
  onOpenTriageChoice: () => void;
  onOpenReturn: () => void;
  onOpenInternalClose: () => void;
  onOpenHandover: (mode: "pass" | "fail") => void;
  onOpenBlocker: () => void;
  onEndBlocker: (blocker: CaseBlockerItem) => void;
  onNavigateSubmit: () => void;
}

export function CaseMobileActionBar({
  caseData: c,
  isPM,
  canEditFieldWork,
  isTerminal,
  isInternalSelfClose,
  activeBlockers,
  onOpenTriageChoice,
  onOpenReturn,
  onOpenInternalClose,
  onOpenHandover,
  onOpenBlocker,
  onEndBlocker,
  onNavigateSubmit,
}: CaseMobileActionBarProps) {
  if (isTerminal) return null;

  let content: ReactNode = null;
  if (isPM && (c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage")) {
    content = (
      <button
        type="button"
        onClick={onOpenTriageChoice}
        className="flex-1 h-11 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
      >
        <span className="material-symbols-outlined !text-[18px]">how_to_reg</span>
        <span>選擇簽核判定</span>
      </button>
    );
  } else if (isPM && c.status === "submitted") {
    content = (
      <>
        <button
          type="button"
          onClick={onOpenReturn}
          className="flex-1 h-11 rounded-lg border border-danger text-danger bg-danger-bg/40 hover:bg-danger-bg/80 text-sm font-semibold transition-colors"
        >
          退回重工
        </button>
        <button
          type="button"
          onClick={onOpenInternalClose}
          className="flex-1 h-11 rounded-lg bg-success hover:opacity-90 text-white text-sm font-semibold transition-opacity"
        >
          內部結案
        </button>
      </>
    );
  } else if (isPM && c.status === "internally_closed" && !isInternalSelfClose) {
    content = (
      <>
        <button
          type="button"
          onClick={() => onOpenHandover("fail")}
          className="flex-1 h-11 rounded-lg border border-danger text-danger bg-danger-bg/40 hover:bg-danger-bg/80 text-sm font-semibold transition-colors"
        >
          點交未過
        </button>
        <button
          type="button"
          onClick={() => onOpenHandover("pass")}
          className="flex-1 h-11 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors"
        >
          點交通過
        </button>
      </>
    );
  } else if (canEditFieldWork && c.status === "processing") {
    content = (
      <>
        <button
          type="button"
          onClick={() => {
            if (activeBlockers.length > 0) {
              onEndBlocker(activeBlockers[0]);
            } else {
              onOpenBlocker();
            }
          }}
          className={`flex-1 h-11 rounded-lg border text-sm font-semibold inline-flex items-center justify-center gap-1 shadow-sm cursor-pointer transition active:scale-[0.98] ${
            activeBlockers.length > 0
              ? "border-amber-700 bg-amber-50 text-amber-900 hover:bg-amber-100 border-warning-border bg-warning-bg text-warning dark:hover:bg-[#382C1E]"
              : "border-warning bg-warning-bg/40 text-warning hover:bg-warning-bg/70"
          }`}
        >
          <span className="material-symbols-outlined !text-[18px]">
            {activeBlockers.length > 0 ? "lock_open" : "block"}
          </span>
          <span>{activeBlockers.length > 0 ? "結束卡關" : "登記卡關"}</span>
        </button>
        <button
          type="button"
          disabled={activeBlockers.length > 0}
          title={activeBlockers.length > 0 ? "卡關中無法提交驗證，請先結束卡關" : undefined}
          onClick={onNavigateSubmit}
          className="flex-1 h-11 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span className="material-symbols-outlined !text-[18px]">task_alt</span>
          <span>提交驗證</span>
        </button>
      </>
    );
  }

  if (!content) return null;

  return (
    <div className="md:hidden fixed bottom-[72px] left-0 right-0 z-30 bg-surface/95 backdrop-blur-sm border-t border-border px-3 py-2 flex items-center gap-2 shadow-sm">
      {content}
    </div>
  );
}
