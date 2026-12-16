import type { CaseBlockerItem, CaseDecisionItem, CaseDetail } from "../types";

interface CaseWorkflowPipelineProps {
  caseData: CaseDetail;
  activeBlockers: CaseBlockerItem[];
  returnDecision: CaseDecisionItem | null;
  isInternalSelfClose: boolean;
}

export function CaseWorkflowPipeline({
  caseData: c,
  activeBlockers,
  returnDecision,
  isInternalSelfClose,
}: CaseWorkflowPipelineProps) {
  const hasActiveBlocker = activeBlockers.length > 0;
  const primaryBlocker = activeBlockers[0];
  const isStopped = c.status === "voided" || c.status === "merged";
  const isReturnedTriage = c.status === "returned_triage";
  const hasReworkReturn =
    c.status === "processing" &&
    (Boolean(returnDecision) ||
      (c.audit_logs ?? []).some((l) => l.action === "return" || l.action === "handover_fail"));

  const stageIndex =
    c.status === "new" || c.status === "pending_triage" || isReturnedTriage || isStopped
      ? 1
      : c.status === "processing"
        ? 2
        : c.status === "submitted"
          ? 3
          : c.status === "internally_closed"
            ? isInternalSelfClose
              ? 6
              : 5
            : c.status === "externally_closed"
              ? 6
              : 1;

  const steps = [
    { key: "created", label: "通報建案" },
    {
      key: "review",
      label: isReturnedTriage
        ? "審核退回"
        : c.status === "voided"
          ? "已作廢"
          : c.status === "merged"
            ? "已合併"
            : "審核進入",
    },
    {
      key: "processing",
      label: hasActiveBlocker ? `處理中／${primaryBlocker?.reason_category || "卡關"}` : "處理中",
    },
    { key: "submitted", label: "待驗證" },
    { key: "internally_closed", label: "內部結案" },
    { key: "externally_closed", label: isInternalSelfClose ? "免點交" : "外部點交" },
  ];

  return (
    <div className="py-2.5">
      {/* 6 階段進程條（無欄框、頭尾對齊下方關卡卡） */}
      <div className="grid grid-cols-6 gap-1 items-start">
        {steps.map((st, idx) => {
          const done =
            !isStopped &&
            (idx < stageIndex ||
              c.status === "externally_closed" ||
              (isInternalSelfClose && idx <= 5));
          const current =
            !isStopped &&
            idx === stageIndex &&
            c.status !== "externally_closed" &&
            !isInternalSelfClose;
          const isBlockedStep = st.key === "processing" && hasActiveBlocker;
          const isStoppedStep = st.key === "review" && isStopped;
          const isReturnedNode =
            (st.key === "review" && isReturnedTriage) ||
            (st.key === "submitted" && hasReworkReturn);

          const circleClass = isStoppedStep
            ? "bg-danger text-white ring-2 ring-danger/30"
            : isReturnedNode
              ? "bg-slate-400 text-white"
              : isBlockedStep
                ? "bg-orange-500 text-white ring-2 ring-orange-300"
                : done
                  ? "bg-[#7FA08E] text-white"
                  : current
                    ? "bg-primary text-white ring-2 ring-primary/30"
                    : "bg-surface text-ink-muted border border-border";

          const labelClass = isStoppedStep
            ? "font-bold text-danger"
            : isReturnedNode
              ? "font-semibold text-slate-500"
              : isBlockedStep
                ? "font-bold text-orange-600 underline decoration-dotted"
                : current
                  ? "font-bold text-primary"
                  : done
                    ? "font-medium text-[#5E7C6B]"
                    : "text-ink-muted";

          return (
            <div key={st.key} className="relative flex flex-col items-center gap-1.5 min-w-0">
              {idx < steps.length - 1 && (
                <div
                  className={`absolute top-3 left-1/2 w-full h-0.5 ${
                    done ? "bg-[#B2C9BC]" : "bg-border"
                  }`}
                />
              )}
              <span
                className={`relative z-10 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${circleClass}`}
              >
                {isStoppedStep ? "!" : isBlockedStep ? "⚠" : done ? "✓" : idx}
              </span>
              <span className={`text-xs sm:text-[13px] leading-tight text-center break-words w-full px-0.5 ${labelClass}`}>
                {st.label}
                {isReturnedNode && (
                  <span className="block text-[11px] text-slate-500 font-medium mt-0.5">
                    （退回）
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
