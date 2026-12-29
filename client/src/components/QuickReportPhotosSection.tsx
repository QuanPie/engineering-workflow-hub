import { useRef } from "react";
import { getDisplayName, getProjectName } from "../api";
import { useI18n } from "../i18n";
import type { PhotoAnnotationData } from "./PhotoAnnotator";
import { WhiteboardMetadataFields } from "./WhiteboardMetadataFields";

export interface QuickReportPhotoItem {
  file: File;
  originalFile: File;
  previewUrl: string;
  phase: string;
  capturedAt: string;
  capturedAtSource: "exif" | "upload";
  boardLocation: string;
  boardSummary: string;
  annotationData?: PhotoAnnotationData;
}

interface QuickReportPhotosSectionProps {
  photos: QuickReportPhotoItem[];
  activePhotoIdx: number;
  defaultLocation: string;
  defaultSummary: string;
  canAnalyzeWithAi?: boolean;
  aiBusy?: boolean;
  onAnalyzeWithAi?: () => void;
  onSelectActivePhoto: (idx: number) => void;
  onPickFiles: (files: FileList | null) => void;
  onEditPhoto: (idx: number) => void;
  onRemovePhoto: (idx: number) => void;
  onUpdatePhotoMeta: (idx: number, patch: { boardLocation?: string; boardSummary?: string }) => void;
}

export function QuickReportPhotosSection({
  photos,
  activePhotoIdx,
  defaultLocation,
  defaultSummary,
  canAnalyzeWithAi = false,
  aiBusy = false,
  onAnalyzeWithAi,
  onSelectActivePhoto,
  onPickFiles,
  onEditPhoto,
  onRemovePhoto,
  onUpdatePhotoMeta,
}: QuickReportPhotosSectionProps) {
  const { t } = useI18n();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const activePhoto = photos[activePhotoIdx] ?? photos[0] ?? null;
  const resolvedIdx = photos[activePhotoIdx] ? activePhotoIdx : 0;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-semibold text-ink">
          現場照片 <span className="text-danger">*</span>
        </label>
        <span className="text-xs text-ink-muted">
          {photos.length > 0 ? `已附 ${photos.length} 張` : "至少需上傳 1 張"}
        </span>
      </div>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          onPickFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          onPickFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className="w-full min-h-[52px] rounded-xl bg-primary hover:bg-primary-hover text-white font-semibold text-sm flex items-center justify-center gap-2 apple-shadow-card active:scale-[0.98] transition-[background-color,transform] apple-ease"
        >
          <span className="material-symbols-outlined !text-[20px]">photo_camera</span>
          <span>{t("photo.takeCamera")}</span>
        </button>
        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          className="w-full min-h-[52px] rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 text-primary font-semibold text-sm flex items-center justify-center gap-2 apple-shadow-card active:scale-[0.98] transition-[background-color,transform] apple-ease"
        >
          <span className="material-symbols-outlined !text-[20px]">photo_library</span>
          <span>{t("photo.pickGallery")}</span>
        </button>
      </div>

      {photos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {photos.map((p, idx) => (
            <div
              key={idx}
              onClick={() => onSelectActivePhoto(idx)}
              className={`relative rounded-2xl overflow-hidden border bg-surface cursor-pointer transition-colors ${
                idx === resolvedIdx ? "border-primary ring-2 ring-primary/20" : "border-border hover:border-primary/60"
              }`}
            >
              <img
                src={p.previewUrl}
                alt={`現場照片 ${idx + 1}`}
                className="w-full h-24 object-cover"
                loading="lazy"
                decoding="async"
              />
              <button
                type="button"
                aria-label="移除照片"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemovePhoto(idx);
                }}
                className="absolute top-1 right-1 min-h-[32px] min-w-[32px] rounded-full bg-surface/90 text-ink hover:text-danger border border-border inline-flex items-center justify-center apple-shadow-card"
              >
                <span className="material-symbols-outlined !text-[16px]">close</span>
              </button>
              <div className="p-1.5 flex items-center justify-between gap-1 bg-surface">
                <span className="text-[11px] font-medium text-ink-muted truncate">
                  {p.capturedAtSource === "exif" ? t("whiteboard.sourceExif") : t("whiteboard.sourceUpload")}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditPhoto(idx);
                  }}
                  className="min-h-[36px] text-xs font-semibold text-primary px-2 rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80"
                >
                  標註
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activePhoto && (
        <>
          {canAnalyzeWithAi && onAnalyzeWithAi && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                disabled={aiBusy}
                aria-busy={aiBusy}
                onClick={onAnalyzeWithAi}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 text-primary text-xs font-semibold disabled:opacity-60"
              >
                <span className={`material-symbols-outlined !text-[16px] ${aiBusy ? "animate-spin" : ""}`}>
                  {aiBusy ? "progress_activity" : "auto_awesome"}
                </span>
                <span className={aiBusy ? "animate-pulse" : undefined}>{aiBusy ? "AI 分析中..." : "AI 分析照片"}</span>
              </button>
            </div>
          )}
          <WhiteboardMetadataFields
          compact
          projectName={getProjectName()}
          reporter={getDisplayName() ?? "—"}
          capturedAt={activePhoto.capturedAt}
          capturedAtSource={activePhoto.capturedAtSource}
          location={activePhoto.boardLocation || defaultLocation}
          onLocationChange={(val) => onUpdatePhotoMeta(resolvedIdx, { boardLocation: val })}
          summary={activePhoto.boardSummary || defaultSummary}
          onSummaryChange={(val) => onUpdatePhotoMeta(resolvedIdx, { boardSummary: val })}
        />
        </>
      )}
    </section>
  );
}
