import { Link } from "react-router-dom";
import type { CaseBlockerItem, CaseDetail } from "../types";

interface CaseActionCardProps {
  caseData: CaseDetail;
  isPM: boolean;
  canEditFieldWork: boolean;
  busy: boolean;
  isTerminal: boolean;
  isInternalSelfClose: boolean;
  activeBlockers: CaseBlockerItem[];
  hasBeforeGate: boolean;
  hasAfterGate: boolean;
  readyToSubmit: boolean;
  onOpenReject: (mode: "void" | "return") => void;
  onOpenMerge: () => void;
  onOpenAssign: () => void;
  onOpenBlocker: () => void;
  onEndBlocker: (blocker: CaseBlockerItem) => void;
  onEditProcessing: () => void;
  onNavigateSubmit: () => void;
  onOpenReturn: () => void;
  onOpenInternalClose: () => void;
  onOpenHandover: (mode: "pass" | "fail") => void;
  onNavigateHandoverTab: () => void;
}

export function CaseActionCard({
  caseData: c,
  isPM,
  canEditFieldWork,
  busy,
  isTerminal,
  isInternalSelfClose,
  activeBlockers,
  hasBeforeGate,
  hasAfterGate,
  readyToSubmit,
  onOpenReject,
  onOpenMerge,
  onOpenAssign,
  onOpenBlocker,
  onEndBlocker,
  onEditProcessing,
  onNavigateSubmit,
  onOpenReturn,
  onOpenInternalClose,
  onOpenHandover,
  onNavigateHandoverTab,
}: CaseActionCardProps) {
  return (
    <>
      {(c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage") && (
        <div
          className={`rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border ${
            c.status === "returned_triage"
              ? "bg-danger-bg/40 border-danger/40"
              : "bg-primary-light/70 border-primary/40"
          }`}
        >
          <div className="space-y-0.5">
            <div
              className={`text-sm font-bold flex items-center gap-1.5 ${
                c.status === "returned_triage" ? "text-danger" : "text-primary"
              }`}
            >
              <span className="material-symbols-outlined text-[18px] shrink-0">
                {c.status === "returned_triage" ? "undo" : "verified"}
              </span>
              <span>
                {c.status === "returned_triage" ? "關卡 1：審核退回補件" : "關卡 1：審核進入"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {c.status === "returned_triage"
                ? "請依退回原因補齊照片或資訊後，由工程主管重新確認簽核派工或作廢。"
                : "待工程主管確認簽核（本階段僅限簽核派工、退回、作廢或合併）。簽核派工必填：負責工程師、承攬商、預計改善日；退回與作廢皆須填寫原因。"}
            </p>
          </div>
          {isPM ? (
            <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => onOpenReject("void")}
                className="h-10 px-3 rounded-2xl border border-danger/50 bg-surface hover:bg-danger-bg/40 text-danger text-xs font-semibold transition-colors"
              >
                作廢
              </button>
              <button
                type="button"
                onClick={() => onOpenReject("return")}
                className="h-10 px-3 rounded-2xl border border-warning/60 bg-surface hover:bg-warning-bg/50 text-warning text-xs font-semibold transition-colors"
              >
                退回補件
              </button>
              <button
                type="button"
                onClick={onOpenMerge}
                className="h-10 px-3 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-semibold transition-colors"
              >
                判定重複
              </button>
              <button
                type="button"
                onClick={onOpenAssign}
                className="h-10 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-[background-color,transform] apple-ease active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-[18px]">how_to_reg</span>
                <span>確認簽核並派工</span>
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-primary bg-surface px-3 py-1.5 rounded-xl border border-primary/20">
              {c.status === "returned_triage" ? "已退回待補件" : "等待工程主管簽核"}
            </span>
          )}
        </div>
      )}

      {c.status === "processing" && (
        <div className="bg-surface border border-warning/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="text-sm font-bold text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-warning text-[18px] shrink-0">engineering</span>
              <span>關卡 2：處理中</span>
            </div>
            <p className="text-xs text-ink-muted">現場改善追蹤中，提交驗證前須完成以下必填檢查：</p>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className={`inline-flex items-center gap-1 ${hasBeforeGate ? "text-success font-semibold" : "text-danger font-semibold"}`}>
                <span className="material-symbols-outlined !text-[15px] shrink-0">
                  {hasBeforeGate ? "check_circle" : "cancel"}
                </span>
                <span>{hasBeforeGate ? "改善前照片（或略過理由）" : "缺改善前照片（或略過理由）"}</span>
              </span>
              <span className={`inline-flex items-center gap-1 ${hasAfterGate ? "text-success font-semibold" : "text-danger font-semibold"}`}>
                <span className="material-symbols-outlined !text-[15px] shrink-0">
                  {hasAfterGate ? "check_circle" : "cancel"}
                </span>
                <span>{hasAfterGate ? "改善後照片" : "缺改善後照片（無法略過）"}</span>
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {canEditFieldWork && (
              <button
                type="button"
                onClick={() => {
                  if (activeBlockers.length > 0) {
                    onEndBlocker(activeBlockers[0]);
                  } else {
                    onOpenBlocker();
                  }
                }}
                className={`hidden md:inline-flex h-9 px-3 rounded-xl border text-xs font-semibold items-center gap-1 cursor-pointer transition-[background-color,opacity,transform] apple-ease active:scale-[0.98] ${
                  activeBlockers.length > 0
                    ? "border-warning-border bg-warning-bg text-warning hover:opacity-90"
                    : "border-warning bg-warning-bg/40 text-warning hover:bg-warning-bg/70"
                }`}
              >
                <span className="material-symbols-outlined !text-[15px]">
                  {activeBlockers.length > 0 ? "lock_open" : "block"}
                </span>
                <span>{activeBlockers.length > 0 ? "結束卡關" : "登記卡關"}</span>
              </button>
            )}
            {isPM && (
              <>
                <button
                  type="button"
                  onClick={onEditProcessing}
                  className="hidden md:inline-flex h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink items-center transition-colors"
                >
                  變更派工
                </button>
                <button
                  type="button"
                  onClick={onOpenMerge}
                  className="hidden md:inline-flex h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink items-center transition-colors"
                >
                  判定重複
                </button>
              </>
            )}
            {canEditFieldWork && (
              <button
                type="button"
                disabled={activeBlockers.length > 0}
                title={activeBlockers.length > 0 ? "卡關中無法提交驗證，請先結束卡關" : undefined}
                onClick={onNavigateSubmit}
                className={`hidden md:inline-flex h-9 px-4 rounded-xl text-xs font-semibold items-center gap-1 transition-[background-color,opacity,transform] apple-ease active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${
                  readyToSubmit
                    ? "bg-success hover:opacity-90 text-white"
                    : "bg-primary hover:bg-primary-hover text-white"
                }`}
              >
                <span className="material-symbols-outlined !text-[15px]">task_alt</span>
                <span>{readyToSubmit ? "提交內部驗證" : "前往補件並提交"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {c.status === "submitted" && (
        <div className="bg-primary-light/60 border border-primary/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-primary text-[18px] shrink-0">fact_check</span>
              <span>關卡 3：待驗證</span>
            </div>
            <p className="text-xs text-ink-muted">
              照片與進度已鎖定；內部結案必填「原因分類」，若未達標準請退回重工（Rework）並記錄責任歸屬。
            </p>
          </div>
          {isPM ? (
            <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={onOpenReturn}
                disabled={busy}
                className="h-10 px-4 rounded-2xl border border-danger/60 bg-surface hover:bg-danger-bg/40 text-danger text-xs font-semibold transition-colors"
              >
                退回重工（Rework）
              </button>
              <button
                type="button"
                onClick={onOpenInternalClose}
                disabled={busy}
                className="h-10 px-4 rounded-2xl bg-success hover:opacity-90 text-white text-sm font-semibold transition-[opacity,transform] apple-ease active:scale-[0.98]"
              >
                內部結案
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-primary bg-surface px-3 py-1.5 rounded-xl border border-primary/20">
              已送交工程主管審核中
            </span>
          )}
        </div>
      )}

      {c.status === "internally_closed" && !isInternalSelfClose && (
        <div className="bg-success-bg border border-success/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-bold text-success flex items-center gap-1.5 flex-wrap">
              <span className="material-symbols-outlined text-success text-[18px] shrink-0">event_available</span>
              <span>關卡 4：內部結案</span>
              {c.active_handover_name ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-success/30 text-xs font-medium text-ink">
                  <span className="material-symbols-outlined !text-[14px] text-success">inventory_2</span>
                  <span>所屬點交批次：{c.active_handover_name}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-bg text-warning text-xs font-medium">
                  <span className="material-symbols-outlined !text-[14px]">info</span>
                  <span>尚未排入預定點交批次</span>
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted">
              {c.active_handover_id
                ? `待外部點交登記${c.active_handover_draft_result ? `；已有「${c.active_handover_draft_result === "pass" ? "通過" : "未過"}」草稿` : ""}${c.reporter_party_id ? `（提出方：${c.reporter_party_id}）` : ""}。`
                : "此案尚未排入預定點交批次，請前往案件清單的點交模式建立或加入批次。"}
            </p>
          </div>
          {isPM && (
            <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {c.active_handover_id ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenHandover("fail")}
                    disabled={busy}
                    className="h-10 px-3.5 rounded-2xl border border-danger text-danger bg-surface hover:bg-danger-bg/40 text-xs font-semibold transition-colors"
                  >
                    點交未過（退回重工）
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenHandover("pass")}
                    disabled={busy}
                    className="h-10 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98]"
                  >
                    點交通過（外部結案）
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onNavigateHandoverTab}
                  disabled={busy}
                  className="h-10 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-[background-color,transform] apple-ease active:scale-[0.98]"
                >
                  <span className="material-symbols-outlined !text-[16px]">inventory_2</span>
                  <span>前往點交模式</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {isTerminal && (
        <div className="bg-surface-muted border border-border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-success text-[18px]">lock</span>
              <span>
                {c.status === "voided"
                  ? "此案件已作廢（唯讀鎖定）"
                  : c.status === "merged"
                    ? "此案件已判定重複並合併（唯讀鎖定）"
                    : isInternalSelfClose
                      ? "內部結案完成（提出方為我方，已進入唯讀終態）"
                      : "外部點交完成，案件已結案鎖定（唯讀）"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              終態案件不可再修改、上傳照片或新增進度；若結案後再發生問題，請開立新關聯案。
            </p>
          </div>
          <Link
            to="/report"
            className="h-9 px-3.5 rounded-xl border border-primary/40 bg-surface hover:bg-primary-light text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            <span className="material-symbols-outlined !text-[15px]">add_circle</span>
            <span>結案後開新關聯案</span>
          </Link>
        </div>
      )}
    </>
  );
}
