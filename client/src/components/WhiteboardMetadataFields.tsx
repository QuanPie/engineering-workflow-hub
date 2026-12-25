import { useI18n } from "../i18n";

interface WhiteboardMetadataFieldsProps {
  projectName: string;
  reporter: string;
  capturedAt: string;
  capturedAtSource: "exif" | "upload";
  location: string;
  onLocationChange: (val: string) => void;
  summary: string;
  onSummaryChange: (val: string) => void;
  compact?: boolean;
}

export function WhiteboardMetadataFields({
  projectName,
  reporter,
  capturedAt,
  capturedAtSource,
  location,
  onLocationChange,
  summary,
  onSummaryChange,
  compact = false,
}: WhiteboardMetadataFieldsProps) {
  const { t } = useI18n();

  return (
    <div className="rounded-xl border border-border bg-surface-muted/60 p-3 space-y-2.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink inline-flex items-center gap-1">
          <span className="material-symbols-outlined !text-[15px] text-primary">fact_check</span>
          <span>{t("whiteboard.title")}</span>
        </span>
        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-primary-light text-primary border border-primary/25">
          {capturedAtSource === "exif" ? t("whiteboard.sourceExif") : t("whiteboard.sourceUpload")}
        </span>
      </div>

      <div className={`grid ${compact ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3"} gap-2 text-xs`}>
        <div className="rounded-lg border border-border/80 bg-surface-muted px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted flex items-center gap-1">
            <span className="material-symbols-outlined !text-[12px]">lock</span>
            <span>{t("whiteboard.project")}</span>
          </div>
          <div className="font-semibold text-ink truncate mt-0.5">{projectName || "—"}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-surface-muted px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted flex items-center gap-1">
            <span className="material-symbols-outlined !text-[12px]">lock</span>
            <span>{t("whiteboard.reporter")}</span>
          </div>
          <div className="font-semibold font-mono-num text-ink truncate mt-0.5">{reporter || "—"}</div>
        </div>
        <div className="rounded-lg border border-border/80 bg-surface-muted px-2.5 py-1.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-ink-muted flex items-center gap-1">
            <span className="material-symbols-outlined !text-[12px]">lock</span>
            <span>{t("whiteboard.capturedAt")}</span>
          </div>
          <div className="font-semibold font-mono-num text-ink truncate mt-0.5">{capturedAt || "—"}</div>
        </div>
      </div>

      <p className="text-[11px] text-ink-muted">{t("whiteboard.lockedHint")}</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">{t("whiteboard.location")}</label>
          <input
            type="text"
            value={location}
            onChange={(e) => onLocationChange(e.target.value)}
            maxLength={200}
            className="w-full min-h-[44px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm text-ink focus:border-primary focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">{t("whiteboard.summary")}</label>
          <input
            type="text"
            value={summary}
            onChange={(e) => onSummaryChange(e.target.value)}
            maxLength={500}
            className="w-full min-h-[44px] rounded-lg border border-border bg-surface px-3 text-base md:text-sm text-ink focus:border-primary focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
