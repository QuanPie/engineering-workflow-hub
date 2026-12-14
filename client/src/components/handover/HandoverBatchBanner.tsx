import type { HandoverSummary } from "../../types";

interface HandoverBatchBannerProps {
  handover: HandoverSummary;
  onEdit: () => void;
  onRecordResult: () => void;
  onClear: () => void;
}

export function HandoverBatchBanner({
  handover,
  onEdit,
  onRecordResult,
  onClear,
}: HandoverBatchBannerProps) {
  const isCompleted = handover.status === "completed";
  const planned = handover.planned_date ? String(handover.planned_date).slice(0, 10) : null;

  return (
    <div className="bg-primary-light/40 border border-primary/30 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-primary">fact_check</span>
          <span className="font-bold text-ink text-sm">{handover.name}</span>
          {handover.locations?.map((location) => <span key={location.id} className="px-2 py-0.5 rounded-full bg-white/70 border border-primary/20 text-[10px] text-ink-muted">{location.name}</span>)}
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
              isCompleted ? "bg-success-bg text-success" : "bg-primary-light text-primary"
            }`}
          >
            {isCompleted ? "已完成" : "預定中"}
          </span>
          <span className="text-xs text-ink-muted font-mono-num">
            預定點交日：{planned ?? "未設定"}
          </span>
          {handover.handover_date && (
            <span className="text-xs text-success font-mono-num">
              實際點交日：{String(handover.handover_date).slice(0, 10)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
          {handover.locations?.map((location) => <span key={location.id} className="px-2 py-0.5 rounded-full bg-white border border-primary/20 text-ink">{location.name}</span>)}
          <div className="flex items-center gap-2">
            <span>準備度</span>
            <div className="w-28 h-2 bg-surface rounded-full overflow-hidden border border-border">
              <div className="h-full bg-primary rounded-full" style={{ width: `${handover.readiness_pct}%` }} />
            </div>
            <span className="font-mono-num font-semibold text-ink">
              {handover.readiness_pct}%（{handover.ready_cases}/{handover.total_cases} 件已內部結案）
            </span>
          </div>
          <span>
            通過 {handover.passed_cases} ／ 未過 {handover.failed_cases}
          </span>
          {handover.assignees.length > 0 && (
            <span>指派：{handover.assignees.join("、")}</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onEdit}
          className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-semibold flex items-center gap-1"
        >
          <span className="material-symbols-outlined text-[16px]">edit</span>
          <span>編輯批次</span>
        </button>
        {!isCompleted && (
          <button
            type="button"
            onClick={onRecordResult}
            className="h-9 px-3.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[16px]">assignment_turned_in</span>
            <span>登記點交結果</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClear}
          className="h-9 px-2.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted text-xs"
        >
          清除篩選
        </button>
      </div>
    </div>
  );
}
