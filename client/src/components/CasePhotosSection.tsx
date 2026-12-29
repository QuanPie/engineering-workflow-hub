import { useState } from "react";
import { useI18n } from "../i18n";
import type { EvidenceItem } from "../types";
import { EvidenceImage } from "./EvidenceImage";
import { PhotoWhiteboardModal } from "./PhotoWhiteboardModal";
import { EntityCard } from "./entity/EntityCard";

interface CasePhotosSectionProps {
  activeEvidences: EvidenceItem[];
  phaseLabel: Record<string, string>;
  defaultLocation?: string;
  canEditInfo: boolean;
  canUploadPhoto: boolean;
  highlighted?: boolean;
  onOpenUpload: () => void;
  onSelectLightbox: (ev: EvidenceItem) => void;
  onToggleRepresentative: (ev: EvidenceItem) => Promise<void> | void;
  onRequestPhotoAction: (ev: EvidenceItem) => void;
  onWhiteboardUpdated?: () => void;
}

export function CasePhotosSection({
  activeEvidences,
  phaseLabel,
  defaultLocation = "",
  canEditInfo,
  canUploadPhoto,
  highlighted = false,
  onOpenUpload,
  onSelectLightbox,
  onToggleRepresentative,
  onRequestPhotoAction,
  onWhiteboardUpdated,
}: CasePhotosSectionProps) {
  const { t } = useI18n();
  const [whiteboardTarget, setWhiteboardTarget] = useState<EvidenceItem | null>(null);
  return (
    <div
      id="case-photos-section"
      className={`bg-surface border border-border/80 rounded-3xl p-5 space-y-4 apple-shadow-card transition-shadow duration-300 ${
        highlighted ? "ring-2 ring-warning ring-offset-2 ring-offset-canvas" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-[-0.015em] text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">photo_library</span>
          <span>現場照片（共 <span className="font-mono-num">{activeEvidences.length}</span> 張有效）</span>
        </h2>
        {canEditInfo && (
          <button
            type="button"
            disabled={!canUploadPhoto}
            title={!canUploadPhoto ? "目前狀態已鎖定照片異動" : undefined}
            onClick={onOpenUpload}
            className="h-8 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1 shrink-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-surface"
          >
            <span className="material-symbols-outlined !text-[15px]">edit</span>
            <span>編輯</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(["before", "during", "after"] as const).map((ph) => {
          const items = activeEvidences.filter((e: EvidenceItem) => e.phase === ph);
          return (
            <div key={ph} className="space-y-2.5">
              <div className="text-xs font-semibold text-ink border-b border-border/60 pb-1.5">
                {phaseLabel[ph]} ({items.length})
              </div>
              <div className="space-y-3">
                {items.length === 0 ? (
                  <div className="text-xs text-ink-muted py-3">尚無照片</div>
                ) : (
                  items.map((ev: EvidenceItem) => (
                    <EntityCard
                      key={ev.id}
                      padding="none"
                      className="overflow-hidden !space-y-0"
                      mediaSlot={
                        <EvidenceImage
                          evidenceId={ev.id}
                          cacheKey={ev.file_hash}
                          alt={ev.caption ?? ph}
                          onClick={() => onSelectLightbox(ev)}
                          className="w-full h-36 object-cover cursor-zoom-in hover:opacity-95 transition-opacity block"
                        />
                      }
                      actionSlot={
                        canUploadPhoto ? (
                          <div className="grid grid-cols-3 divide-x divide-border/60 border-t border-border/60 bg-surface-muted/40">
                            <button
                              type="button"
                              title={ev.is_representative ? "取消代表照片" : "設為代表照片"}
                              aria-label={ev.is_representative ? "取消代表照片" : "設為代表照片"}
                              onClick={() => onToggleRepresentative(ev)}
                              className={`h-9 inline-flex items-center justify-center transition-colors ${
                                ev.is_representative
                                  ? "text-warning hover:bg-surface-muted"
                                  : "text-ink-muted hover:text-warning hover:bg-surface-muted"
                              }`}
                            >
                              <span
                                className="material-symbols-outlined !text-[18px]"
                                style={{ fontVariationSettings: ev.is_representative ? "'FILL' 1" : "'FILL' 0" }}
                              >
                                star
                              </span>
                            </button>
                            <button
                              type="button"
                              title={t("whiteboard.title")}
                              aria-label={t("whiteboard.title")}
                              onClick={() => setWhiteboardTarget(ev)}
                              className="h-9 inline-flex items-center justify-center text-ink-muted hover:text-primary hover:bg-surface-muted transition-colors"
                            >
                              <span className="material-symbols-outlined !text-[18px]">edit_note</span>
                            </button>
                            <button
                              type="button"
                              title="移除或作廢照片"
                              aria-label="移除或作廢照片"
                              onClick={() => onRequestPhotoAction(ev)}
                              className="h-9 inline-flex items-center justify-center text-ink-muted hover:text-danger hover:bg-danger-bg transition-colors"
                            >
                              <span className="material-symbols-outlined !text-[18px]">delete</span>
                            </button>
                          </div>
                        ) : ev.is_representative ? (
                          <div className="px-2.5 py-1.5 border-t border-border/60 bg-surface-muted/40 flex items-center justify-center gap-1 text-[11px] font-semibold text-warning">
                            <span
                              className="material-symbols-outlined !text-[14px]"
                              style={{ fontVariationSettings: "'FILL' 1" }}
                            >
                              star
                            </span>
                            <span>代表照片</span>
                          </div>
                        ) : undefined
                      }
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 上傳照片（僅新建立／處理中開放，送審與結案後鎖定） */}
      {canUploadPhoto ? (
        <div className="pt-3 border-t border-border/60 flex items-center justify-end">
          <button
            type="button"
            onClick={onOpenUpload}
            className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-[background-color,transform] apple-ease active:scale-[0.98]"
          >
            <span className="material-symbols-outlined !text-[16px]">add_a_photo</span>
            <span>上傳照片</span>
          </button>
        </div>
      ) : (
        <div className="pt-2 border-t border-border/60 text-xs text-ink-muted">
          目前狀態已鎖定照片異動（僅「處理中／退回重派」可上傳或移除照片）。
        </div>
      )}

      <PhotoWhiteboardModal
        evidence={whiteboardTarget}
        defaultLocation={defaultLocation}
        onClose={() => setWhiteboardTarget(null)}
        onSaved={() => onWhiteboardUpdated?.()}
      />
    </div>
  );
}
