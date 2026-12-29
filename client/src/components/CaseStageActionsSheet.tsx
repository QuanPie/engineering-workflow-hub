import type { StageActionItem, StageActionTone } from "../hooks/useCaseStageActions";
import { useI18n } from "../i18n";
import { Dialog } from "./Dialog";

interface CaseStageActionsSheetProps {
  open: boolean;
  title: string;
  actions: StageActionItem[];
  onClose: () => void;
}

const ROW_TONE_CLASSES: Record<StageActionTone, string> = {
  primary: "text-primary hover:bg-primary-light/60",
  success: "text-success hover:bg-success-bg/50",
  warning: "text-warning hover:bg-warning-bg/50",
  danger: "text-danger hover:bg-danger-bg/50",
  neutral: "text-ink hover:bg-surface-muted",
};

export function CaseStageActionsSheet({
  open,
  title,
  actions,
  onClose,
}: CaseStageActionsSheetProps) {
  const { t } = useI18n();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="sheet-bottom"
      zIndexClass="z-[45]"
      backdropClassName="md:hidden bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
      panelClassName="w-[calc(100%-1.5rem)] mx-auto max-h-[70dvh] overflow-y-auto mb-[calc(5.25rem_+_env(safe-area-inset-bottom))] bg-surface border border-border rounded-3xl p-4 shadow-xl space-y-2"
      ariaLabel={title || t("caseDetail.stageExceptionTitle")}
    >
      <div className="flex items-center justify-between gap-2 pb-1">
        <h3 className="text-xs font-semibold text-ink-muted px-2">
          {title || t("caseDetail.stageExceptionTitle")}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      <div className="flex flex-col gap-1">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            onClick={() => {
              onClose();
              action.onClick();
            }}
            className={`w-full min-h-[48px] px-3 py-3 rounded-xl flex items-center gap-3 text-sm font-medium text-left transition-colors ${ROW_TONE_CLASSES[action.tone]}`}
          >
            <span className="material-symbols-outlined text-[20px] shrink-0">{action.icon}</span>
            <span className="truncate">{action.label}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
