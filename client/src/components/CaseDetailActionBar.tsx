import type { StageActionItem, StageActionTone } from "../hooks/useCaseStageActions";
import { useI18n } from "../i18n";

interface CaseDetailActionBarProps {
  primaryAction: StageActionItem | null;
  secondaryActions: StageActionItem[];
  hasRemainingAction: boolean;
  onReturnToList: () => void;
  onOpenSheet: () => void;
}

const PRIMARY_TONE_CLASSES: Record<StageActionTone, string> = {
  primary: "bg-primary hover:bg-primary-hover text-white",
  success: "bg-success hover:opacity-90 text-white",
  warning: "border border-warning-border bg-warning-bg text-warning hover:opacity-90",
  danger: "border border-danger/50 bg-danger-bg/60 text-danger hover:bg-danger-bg",
  neutral: "border border-border bg-surface-muted text-ink hover:opacity-90",
};

export function CaseDetailActionBar({
  primaryAction,
  secondaryActions,
  hasRemainingAction,
  onReturnToList,
  onOpenSheet,
}: CaseDetailActionBarProps) {
  const { t } = useI18n();
  const hasSecondary = secondaryActions.length > 0;
  const singleSecondary = secondaryActions.length === 1 ? secondaryActions[0] : null;
  const showState1 = hasRemainingAction && primaryAction !== null;

  return (
    <>
      <div
        aria-hidden="true"
        className="md:hidden pointer-events-none fixed inset-x-0 bottom-0 z-[47] h-28 bg-gradient-to-t from-surface via-surface/55 to-transparent [mask-image:linear-gradient(to_top,black_65%,transparent_100%)]"
      />
      <div className="md:hidden fixed left-3 right-3 bottom-[calc(0.5rem_+_env(safe-area-inset-bottom))] z-[48] rounded-3xl apple-material apple-shadow-float apple-hairline px-2 py-2 flex items-center gap-2 motion-reduce:transition-none">
        {showState1 ? (
          <>
            <button
              type="button"
              onClick={onReturnToList}
              aria-label={t("caseDetail.backToList")}
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl border border-border bg-surface-muted/60 hover:bg-surface-muted text-ink inline-flex items-center justify-center shrink-0 transition-[background-color,transform] apple-ease active:scale-[0.98]"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>

            {singleSecondary ? (
              <button
                type="button"
                onClick={singleSecondary.onClick}
                className="min-h-[44px] h-11 px-3 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-[background-color,transform] apple-ease active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-[18px]">{singleSecondary.icon}</span>
                <span>{singleSecondary.label}</span>
              </button>
            ) : hasSecondary ? (
              <button
                type="button"
                onClick={onOpenSheet}
                aria-label={t("caseDetail.moreActions")}
                className="min-h-[44px] h-11 px-3 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-[background-color,transform] apple-ease active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-[18px]">more_horiz</span>
                <span>{t("caseDetail.moreActions")}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={primaryAction.onClick}
              className={`flex-1 min-w-0 min-h-[44px] h-11 px-3 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-[background-color,opacity,transform] apple-ease active:scale-[0.98] ${
                primaryAction.mutedHint
                  ? "border border-warning-border bg-warning-bg text-warning hover:opacity-90"
                  : PRIMARY_TONE_CLASSES[primaryAction.tone]
              }`}
            >
              <span className="material-symbols-outlined text-[18px] shrink-0">{primaryAction.icon}</span>
              <span className="truncate">{primaryAction.label}</span>
            </button>
          </>
        ) : (
          <>
            {hasSecondary && (
              <button
                type="button"
                onClick={singleSecondary ? singleSecondary.onClick : onOpenSheet}
                aria-label={singleSecondary ? singleSecondary.label : t("caseDetail.moreActions")}
                className="min-h-[44px] h-11 px-3 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-[background-color,transform] apple-ease active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {singleSecondary ? singleSecondary.icon : "more_horiz"}
                </span>
                <span>{singleSecondary ? singleSecondary.label : t("caseDetail.moreActions")}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onReturnToList}
              className="flex-1 min-w-0 min-h-[44px] h-11 px-4 rounded-2xl bg-primary-light hover:bg-primary/15 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-[background-color,transform] apple-ease active:scale-[0.98]"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0">arrow_back</span>
              <span className="truncate">{t("caseDetail.backToList")}</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
