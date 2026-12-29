import { useI18n } from "../i18n";

export default function FloorplanOverview() {
  const { t } = useI18n();

  return (
    <div className="space-y-6 pb-16">
      <div>
        <h1 className="text-[22px] leading-[30px] font-bold tracking-tight text-ink">{t("map.title")}</h1>
      </div>
      <div className="bg-surface border border-dashed border-border rounded-3xl min-h-[420px] flex items-center justify-center text-sm text-ink-muted">
        此功能暫時擱置中
      </div>
    </div>
  );
}
