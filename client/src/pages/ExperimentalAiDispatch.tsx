import { useI18n } from "../i18n";

export default function ExperimentalAiDispatch() {
  const { t } = useI18n();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="material-symbols-outlined text-primary text-[24px]">auto_awesome</span>
        <h1 className="text-xl font-bold text-ink">{t("experimental.aiDispatch.title")}</h1>
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-bg text-warning inline-flex items-center gap-1">
          <span className="material-symbols-outlined !text-[14px]">science</span>
          <span>{t("experimental.badge")}</span>
        </span>
      </div>

      <p className="text-sm text-ink-muted">{t("experimental.aiDispatch.desc")}</p>

      <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-16 text-center">
        <span className="material-symbols-outlined text-ink-muted text-[36px]">construction</span>
        <p className="mt-2 text-sm font-semibold text-ink">{t("experimental.emptyTitle")}</p>
        <p className="mt-1 text-xs text-ink-muted">{t("experimental.emptyDesc")}</p>
      </div>
    </div>
  );
}
