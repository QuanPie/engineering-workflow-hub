import { useState } from "react";
import {
  downloadBlob,
  exportCasePdfBlob,
  getRole,
  isExternalUser,
  openBlobInNewTab,
  type CasePdfExportOptions,
} from "../api";
import { useI18n } from "../i18n";
import { Dialog } from "./Dialog";

interface CasePdfExportModalProps {
  open: boolean;
  caseId: string;
  caseNo: string;
  defaultMode: "progress" | "closure";
  onClose: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function CasePdfExportModal({
  open,
  caseId,
  caseNo,
  defaultMode,
  onClose,
  onSuccess,
  onError,
}: CasePdfExportModalProps) {
  const { t } = useI18n();
  const role = getRole();
  const canSeeInternal =
    role === "admin" || role === "pm" || (role === "engineer" && !isExternalUser());

  const [mode, setMode] = useState<"progress" | "closure">(defaultMode);
  const [sections, setSections] = useState<NonNullable<CasePdfExportOptions["sections"]>>({
    basicInfo: true,
    floorplanPin: true,
    watermarkedPhotos: true,
    publicProgress: true,
    auditLogs: false,
  });
  const [previewing, setPreviewing] = useState(false);

  const toggle = (key: keyof NonNullable<CasePdfExportOptions["sections"]>) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const buildPayload = (): CasePdfExportOptions => ({
    mode,
    sections: {
      ...sections,
      auditLogs: canSeeInternal ? sections.auditLogs : false,
    },
  });

  const handlePreview = async () => {
    const previewTab = window.open("about:blank", "_blank");
    setPreviewing(true);
    try {
      const blob = await exportCasePdfBlob(caseId, buildPayload());
      const ok = openBlobInNewTab(blob, previewTab);
      if (!ok) {
        if (previewTab && !previewTab.closed) previewTab.close();
        const safeNo = caseNo.replace(/[^A-Za-z0-9._-]/g, "_") || caseId;
        downloadBlob(blob, `case-${safeNo}-${mode}.pdf`);
        onSuccess(t("pdf.exportSuccess"));
      }
      onClose();
    } catch (err) {
      if (previewTab && !previewTab.closed) previewTab.close();
      onError(err instanceof Error ? err.message : t("pdf.exportFailed"));
    } finally {
      setPreviewing(false);
    }
  };

  const sectionItems: Array<{
    key: keyof NonNullable<CasePdfExportOptions["sections"]>;
    labelKey: string;
    hidden?: boolean;
  }> = [
    { key: "basicInfo", labelKey: "pdf.section.basicInfo" },
    { key: "floorplanPin", labelKey: "pdf.section.floorplanPin" },
    { key: "watermarkedPhotos", labelKey: "pdf.section.watermarkedPhotos" },
    { key: "publicProgress", labelKey: "pdf.section.publicProgress" },
    { key: "auditLogs", labelKey: "pdf.section.auditLogs", hidden: !canSeeInternal },
  ];

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!previewing) onClose();
      }}
      ariaLabel={t("pdf.modalTitle")}
      panelClassName="bg-surface border border-border/80 rounded-3xl max-w-md w-full p-5 apple-shadow-float space-y-4 motion-reduce:transition-none"
    >
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary">picture_as_pdf</span>
          <h3 className="text-base font-bold text-ink">{t("pdf.modalTitle")}</h3>
        </div>
        <button
          type="button"
          disabled={previewing}
          onClick={onClose}
          aria-label="關閉"
          className="text-ink-muted hover:text-ink disabled:opacity-40"
        >
          <span className="material-symbols-outlined">close</span>
        </button>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold text-ink">{t("pdf.modeLabel")}</div>
        <div className="grid grid-cols-2 gap-2">
          {(["progress", "closure"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                mode === m
                  ? "bg-primary-light text-primary border-primary"
                  : "bg-surface text-ink-muted border-border hover:bg-surface-muted"
              }`}
            >
              {m === "closure" ? t("pdf.mode.closure") : t("pdf.mode.progress")}
            </button>
          ))}
        </div>
        {mode === "closure" && (
          <p className="text-xs text-ink-muted">{t("pdf.closureSignOffHint")}</p>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold text-ink">{t("pdf.sectionsLabel")}</div>
        <div className="space-y-1.5">
          {sectionItems
            .filter((item) => !item.hidden)
            .map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border/70 hover:bg-surface-muted/50 cursor-pointer text-xs text-ink"
              >
                <input
                  type="checkbox"
                  checked={Boolean(sections[item.key])}
                  onChange={() => toggle(item.key)}
                  className="w-4 h-4 rounded-xl border-border text-primary focus:ring-primary"
                />
                <span>{t(item.labelKey)}</span>
              </label>
            ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-border">
        <button
          type="button"
          disabled={previewing}
          onClick={onClose}
          className="h-9 px-3.5 rounded-xl border border-border text-xs font-medium text-ink-muted hover:bg-surface-muted disabled:opacity-40 transition-colors"
        >
          {t("comments.cancel")}
        </button>
        <button
          type="button"
          disabled={previewing}
          onClick={handlePreview}
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors active:translate-y-px disabled:opacity-50"
        >
          <span className="material-symbols-outlined !text-[16px]">open_in_new</span>
          <span>{previewing ? t("pdf.previewing") : t("pdf.previewBtn")}</span>
        </button>
      </div>
    </Dialog>
  );
}
