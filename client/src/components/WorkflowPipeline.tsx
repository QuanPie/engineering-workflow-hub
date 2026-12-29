import React from "react";

export interface PipelineStage {
  key: string;
  label: string;
  owner: string;
  count: number;
  blockedCount?: number;
}

interface WorkflowPipelineProps {
  stages: PipelineStage[];
  activeKey: string | null;
  onSelect: (key: string | null) => void;
}

export function WorkflowPipeline({
  stages,
  activeKey,
  onSelect,
}: WorkflowPipelineProps) {
  return (
    <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">
            專案流程管線（點擊節點篩選案件）
          </h2>
          <p className="text-xs text-ink-muted">
            即時檢視各階段停留件數與負責角色，快速找出瓶頸
          </p>
        </div>
        {activeKey && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-xs font-semibold text-primary hover:underline px-2 py-1"
          >
            清除篩選（顯示全部）
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {stages.map((stage, idx) => {
          const isActive = activeKey === stage.key;
          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => onSelect(isActive ? null : stage.key)}
              className={`relative text-left rounded-2xl p-3 border transition-colors min-h-[84px] flex flex-col justify-between ${
                isActive
                  ? "bg-primary-light border-primary ring-2 ring-primary/25"
                  : "bg-canvas border-border hover:border-primary/60 hover:bg-surface-muted/60"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-ink-muted">
                  {idx + 1}. {stage.label}
                </span>
              </div>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-bold font-mono-num text-ink">
                  {stage.count}
                </span>
                <span className="text-[11px] font-medium text-ink-muted">
                  {stage.owner}
                </span>
              </div>
              {stage.blockedCount && stage.blockedCount > 0 ? (
                <div className="mt-1 text-[11px] font-semibold bg-warning-bg text-warning rounded-2xl px-1.5 py-0.5 inline-flex items-center gap-0.5 w-fit">
                  <span className="material-symbols-outlined !text-[12px]">warning</span>
                  <span>含 {stage.blockedCount} 件卡關</span>
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function WorkflowPipelineStepper({
  stages,
  onSelect,
}: {
  stages: PipelineStage[];
  onSelect: (key: string | null) => void;
}) {
  return (
    <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-base font-bold tracking-[-0.015em] text-ink">
          專案流程管線（點擊節點檢視案件）
        </h2>
        <p className="text-xs text-ink-muted">
          即時檢視各關卡件數與負責角色，點擊節點直接前往 Case 清單
        </p>
      </div>

      {/* 桌機版：水平 5 節點（sm 以上顯示） */}
      <div className="hidden sm:block py-2 -mx-4 sm:-mx-5 overflow-x-auto">
        <div className="grid grid-cols-5 gap-0.5 min-w-[480px] items-stretch">
          {stages.map((stage, idx) => {
            const hasCases = stage.count > 0;
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => onSelect(stage.key)}
                className="group relative flex flex-col items-center gap-2 text-center focus:outline-none cursor-pointer rounded-2xl py-2 transition-colors hover:bg-surface-muted/70"
              >
                {/* 圓球上方：大數字 (1.25x = 30px) ＋ 右下角「件」單位 */}
                <div className="inline-flex items-baseline justify-center gap-0.5 mb-1.5">
                  <span
                    className={`font-mono-num text-[30px] leading-none font-bold transition-colors group-hover:text-primary ${
                      hasCases ? "text-primary" : "text-ink-muted"
                    }`}
                  >
                    {stage.count}
                  </span>
                  <span className="text-xs font-medium text-ink-muted group-hover:text-primary transition-colors">件</span>
                </div>

                {/* 圓球與水平連線（白底無填色圓球；第 1 關左側延伸線暗示前置通報建案流程） */}
                <div className="relative w-full flex items-center justify-center">
                  {idx === 0 && (
                    <div className="absolute top-1/2 -translate-y-1/2 right-1/2 w-1/2 h-0.5 bg-border" />
                  )}
                  {idx < stages.length - 1 && (
                    <div className="absolute top-1/2 -translate-y-1/2 left-1/2 w-full h-0.5 bg-border" />
                  )}
                  <span className="relative z-10 w-6 h-6 rounded-full font-mono-num text-xs font-bold flex items-center justify-center bg-surface text-ink border border-border transition-colors group-hover:bg-primary group-hover:text-white group-hover:border-primary">
                    {idx + 1}
                  </span>
                </div>

                {/* 圓球下面：描述（關卡名稱）與角色 */}
                <div className="space-y-0.5 px-1">
                  <div className="text-xs sm:text-[13px] font-bold text-ink group-hover:text-primary">
                    {stage.label}
                  </div>
                  <div className="text-[11px] text-ink-muted">{stage.owner}</div>
                  {stage.blockedCount && stage.blockedCount > 0 ? (
                    <div className="mt-0.5 text-[10px] font-semibold bg-warning-bg text-warning rounded-2xl px-1.5 py-0.5 inline-flex items-center gap-0.5">
                      <span className="material-symbols-outlined !text-[11px]">warning</span>
                      <span>{stage.blockedCount} 卡關</span>
                    </div>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 手機版：垂直流程時間軸（僅 <640px 顯示） */}
      <div className="sm:hidden">
        {stages.map((stage, idx) => {
          const hasCases = stage.count > 0;
          return (
            <button
              key={`mobile-v-${stage.key}`}
              type="button"
              onClick={() => onSelect(stage.key)}
              className="group w-full flex items-stretch gap-3 text-left focus:outline-none"
            >
              {/* 左側直向連線與圓球（確保相鄰節點線軸無縫連接） */}
              <div className="relative flex flex-col items-center justify-center w-7 shrink-0">
                {idx === 0 && (
                  <>
                    <div className="absolute top-0 bottom-1/2 w-0.5 bg-border" />
                    <div className="absolute top-1/2 bottom-0 w-0.5 bg-border" />
                  </>
                )}
                {idx > 0 && idx < stages.length - 1 && (
                  <div className="absolute top-0 bottom-0 w-0.5 bg-border" />
                )}
                {idx === stages.length - 1 && (
                  <div className="absolute top-0 bottom-1/2 w-0.5 bg-border" />
                )}
                <span className="relative z-10 w-6 h-6 rounded-full font-mono-num text-xs font-bold flex items-center justify-center bg-surface text-ink border border-border group-active:bg-primary group-active:text-white group-active:border-primary">
                  {idx + 1}
                </span>
              </div>

              {/* 右側寬敞橫向列 */}
              <div className="flex-1 my-1 px-3 py-2.5 rounded-2xl border border-border bg-canvas/60 group-active:bg-surface-muted flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink truncate">{stage.label}</div>
                  <div className="text-[11px] text-ink-muted truncate">{stage.owner}</div>
                </div>
                <div className="flex items-baseline gap-0.5 shrink-0">
                  <span
                    className={`font-mono-num text-2xl leading-none font-bold ${
                      hasCases ? "text-primary" : "text-ink-muted"
                    }`}
                  >
                    {stage.count}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">件</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
