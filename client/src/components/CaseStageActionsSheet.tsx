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
  primary: "bg-primary-light/60 text-primary hover:bg-primary-light",
  success: "bg-success-bg/40 text-success hover:bg-success-bg/70",
  warning: "bg-warning-bg/40 text-warning hover:bg-warning-bg/70",
  danger: "bg-danger-bg/40 text-danger hover:bg-danger-bg/70",
  neutral: "bg-surface-muted/60 text-ink hover:bg-surface-muted",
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
      backdropClassName="md:hidden bg-black/35 dark:bg-black/60 backdrop-blur-[4px] motion-reduce:transition-none"
      panelClassName="w-[calc(100%-1.5rem)] mx-auto max-h-[70dvh] overflow-y-auto mb-[calc(4.75rem_+_env(safe-area-inset-bottom))] bg-surface border border-border/80 rounded-3xl p-4 apple-shadow-float space-y-2 motion-reduce:transition-none"
      ariaLabel={title || t("caseDetail.stageExceptionTitle")}
    >
      <div className="flex items-center justify-between gap-2 pb-1">
        <h3 className="text-sm font-bold tracking-[-0.015em] text-ink px-1">
          {title || t("caseDetail.stageExceptionTitle")}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            onClick={() => {
              onClose();
              action.onClick();
            }}
            className={`w-full min-h-[48px] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] ${ROW_TONE_CLASSES[action.tone]}`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="material-symbols-outlined text-[20px] shrink-0">{action.icon}</span>
              <span className="truncate">{action.label}</span>
            </span>
            <span className="material-symbols-outlined text-[18px] opacity-70 shrink-0">
              chevron_right
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
