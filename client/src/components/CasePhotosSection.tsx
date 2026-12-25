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
  onOpenUpload,
  onSelectLightbox,
  onToggleRepresentative,
  onRequestPhotoAction,
  onWhiteboardUpdated,
}: CasePhotosSectionProps) {
  const { t } = useI18n();
  const [whiteboardTarget, setWhiteboardTarget] = useState<EvidenceItem | null>(null);
  return (
    <div className="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">photo_library</span>
          <span>現場照片（共 {activeEvidences.length} 張有效）</span>
        </h2>
        {canEditInfo && (
          <button
            type="button"
            disabled={!canUploadPhoto}
            title={!canUploadPhoto ? "目前狀態已鎖定照片異動" : undefined}
            onClick={onOpenUpload}
            className="h-8 px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-surface"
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
                      gap="tight"
                      padding="none"
                      mediaSlot={
                        <EvidenceImage
                          evidenceId={ev.id}
                          cacheKey={ev.file_hash}
                          alt={ev.caption ?? ph}
                          onClick={() => onSelectLightbox(ev)}
                          className="w-full h-32 object-cover rounded-lg cursor-zoom-in hover:opacity-95 transition-opacity"
                        />
                      }
                      metaSlot={
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-ink-muted truncate">{ev.caption || "無說明"}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {canUploadPhoto ? (
                              <button
                                type="button"
                                title="設為代表照片"
                                onClick={() => onToggleRepresentative(ev)}
                                className={ev.is_representative ? "text-warning font-bold" : "text-ink-muted"}
                              >
                                {ev.is_representative ? "★" : "☆"}
                              </button>
                            ) : ev.is_representative ? (
                              <span className="text-warning font-bold" title="代表照片">★</span>
                            ) : null}
                            {canUploadPhoto && (
                              <button
                                type="button"
                                title={t("whiteboard.title")}
                                onClick={() => setWhiteboardTarget(ev)}
                                className="text-primary hover:text-primary-hover px-1 py-0.5 rounded inline-flex items-center gap-0.5 transition-colors"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit_note</span>
                                <span className="text-[11px]">{t("whiteboard.editBtn")}</span>
                              </button>
                            )}
                            {canUploadPhoto && (
                              <button
                                type="button"
                                title="移除或作廢照片"
                                onClick={() => onRequestPhotoAction(ev)}
                                className="text-ink-muted hover:text-danger p-0.5 rounded transition-colors"
                              >
                                <span className="material-symbols-outlined text-[16px]">delete</span>
                              </button>
                            )}
                          </div>
                        </div>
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
            className="h-9 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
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
