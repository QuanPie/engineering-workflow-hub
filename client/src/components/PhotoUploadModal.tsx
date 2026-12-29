import { useEffect, useRef, useState } from "react";
import { getDisplayName, getProjectName, uploadEvidence } from "../api";
import { useElapsedTimer } from "../hooks/useElapsedTimer";
import { useI18n } from "../i18n";
import {
  compressImageForDraft,
  isLikelyNetworkError,
  saveOfflineDraft,
} from "../lib/offlineDrafts";
import { formatTaipeiDateTime } from "../utils/exif";
import { compositeWhiteboardPhoto, prepareOriginalPhoto } from "../utils/whiteboardCompositor";
import { Dialog } from "./Dialog";
import { PhotoAnnotator, type PhotoAnnotationData } from "./PhotoAnnotator";
import { StitchSelect } from "./StitchSelect";
import { WhiteboardMetadataFields } from "./WhiteboardMetadataFields";

export type PhotoPhase = "before" | "during" | "after";

interface PhotoUploadModalProps {
  open: boolean;
  caseId: string;
  caseNo: string;
  defaultPhase?: PhotoPhase;
  locationCode?: string;
  onClose: () => void;
  onUploaded: (phase: PhotoPhase) => void;
  onError?: (msg: string) => void;
}

export function PhotoUploadModal({
  open,
  caseId,
  caseNo,
  defaultPhase = "before",
  locationCode,
  onClose,
  onUploaded,
  onError,
}: PhotoUploadModalProps) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<PhotoPhase>(defaultPhase);
  const [file, setFile] = useState<File | null>(null);
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [annotation, setAnnotation] = useState<PhotoAnnotationData | undefined>(undefined);
  const [annotating, setAnnotating] = useState(false);
  const [caption, setCaption] = useState("");
  const [boardLocation, setBoardLocation] = useState(locationCode ?? "");
  const [capturedAt, setCapturedAt] = useState(() => formatTaipeiDateTime());
  const [capturedAtSource, setCapturedAtSource] = useState<"exif" | "upload">("upload");
  const [busy, setBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const uploadElapsed = useElapsedTimer(busy);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setPhase(defaultPhase);
      setBoardLocation(locationCode ?? "");
    }
  }, [open, defaultPhase, locationCode]);

  const handleSelectFile = async (f: File | null) => {
    if (!f) return;
    const prepared = await prepareOriginalPhoto(f);
    setOriginalFile(prepared.originalFile);
    setFile(prepared.originalFile);
    setPreviewUrl(prepared.previewUrl);
    setCapturedAt(prepared.capturedAt);
    setCapturedAtSource(prepared.capturedAtSource);
    setAnnotation(undefined);
  };

  const savePhotoDraft = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressImageForDraft(file);
      await saveOfflineDraft({
        id: `pu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        kind: "photo_upload",
        createdAt: new Date().toISOString(),
        status: "pending",
        caseId,
        caseNo,
        phase,
        caption: caption.trim() || undefined,
        fileName: compressed.name,
        fileType: compressed.type,
        blob: compressed.blob,
      });
      setFile(null);
      setPreviewUrl(null);
      setAnnotation(undefined);
      setCaption("");
      onClose();
    } catch (e) {
      onError?.(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    if (!isOnline) {
      await savePhotoDraft();
      return;
    }
    setBusy(true);
    try {
      const baseOrig = originalFile ?? file;
      const source = annotation?.annotatedDataUrl ?? baseOrig;
      const shouldComposite = annotation?.includeMetaOverlay !== false;
      const { watermarkedFile } = shouldComposite
        ? await compositeWhiteboardPhoto(source, {
            projectName: getProjectName(),
            reporter: getDisplayName() ?? "system",
            capturedAt,
            capturedAtSource,
            location: boardLocation.trim(),
            summary: caption.trim(),
          })
        : { watermarkedFile: file };
      await uploadEvidence({
        caseId,
        originalFile: baseOrig,
        watermarkedFile,
        phase,
        caption: caption.trim() || undefined,
        boardLocation: boardLocation.trim(),
        boardSummary: caption.trim(),
      });
      setFile(null);
      setOriginalFile(null);
      setPreviewUrl(null);
      setAnnotation(undefined);
      setCaption("");
      onUploaded(phase);
      onClose();
    } catch (e) {
      if (isLikelyNetworkError(e)) {
        await savePhotoDraft();
        return;
      }
      onError?.(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        closeOnBackdropClick={!busy}
        closeOnEscape={!annotating && !busy}
        dirty={Boolean(file || caption.trim()) && !busy}
        ariaLabelledBy="photo-upload-modal-title"
        panelClassName="w-full max-w-md bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4"
      >
        {({ requestClose }) => (
          <>
          <h3 id="photo-upload-modal-title" className="text-lg font-bold text-ink">上傳照片 — {caseNo}</h3>
          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">照片階段</label>
              <StitchSelect
                ariaLabel="照片階段"
                value={phase}
                onChange={(v) => setPhase(v as PhotoPhase)}
                options={[
                  { value: "before", label: "改善前" },
                  { value: "during", label: "施作中" },
                  { value: "after", label: "改善後" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">選擇圖片 *</label>
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void handleSelectFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void handleSelectFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => cameraRef.current?.click()} className="min-h-[48px] rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 hover:border-primary/70 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">
                  <span className="material-symbols-outlined !text-[18px]">photo_camera</span>
                  <span>{t("photo.takeCamera")}</span>
                </button>
                <button type="button" onClick={() => inputRef.current?.click()} className="min-h-[48px] rounded-xl border border-primary/40 bg-primary-light hover:bg-primary-light/80 hover:border-primary/70 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors">
                  <span className="material-symbols-outlined !text-[18px]">photo_library</span>
                  <span>{t("photo.pickGallery")}</span>
                </button>
              </div>
            </div>
            {previewUrl && (
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-surface-muted/70 border border-border">
                <img
                  src={previewUrl}
                  alt="待上傳預覽"
                  className="w-16 h-16 object-cover rounded-xl border border-border bg-surface-muted shrink-0"
                />
                <div className="flex-1 min-w-0 text-xs">
                  <div className="font-medium text-ink truncate">{file?.name}</div>
                  <div className="text-ink-muted mt-0.5">
                    {annotation?.annotations?.length
                      ? `已加入 ${annotation.annotations.length} 個標註`
                      : "尚未標註"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAnnotating(true)}
                  className="h-9 px-3 rounded-xl border border-primary/40 bg-surface hover:bg-primary-light text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <span className="material-symbols-outlined !text-[15px]">edit</span>
                  <span>標註</span>
                </button>
              </div>
            )}
            {file && (
              <WhiteboardMetadataFields
                compact
                projectName={getProjectName()}
                reporter={getDisplayName() ?? "—"}
                capturedAt={capturedAt}
                capturedAtSource={capturedAtSource}
                location={boardLocation}
                onLocationChange={setBoardLocation}
                summary={caption}
                onSummaryChange={setCaption}
              />
            )}
          </div>
          {!isOnline && (
            <p role="status" className="text-xs bg-warning-bg border border-warning-border text-warning rounded-2xl px-3 py-2">
              目前無網路連線，點擊上傳將自動暫存至本機離線草稿箱。
            </p>
          )}
          {busy && uploadElapsed > 0 && (
            <p role="status" className="text-xs text-primary font-medium">
              {`網路較慢，上傳照片中（已等待 ${uploadElapsed} 秒），請勿關閉視窗...`}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={requestClose}
              className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted"
            >
              取消
            </button>
            {isOnline && (
              <button
                type="button"
                disabled={!file || busy}
                onClick={() => void savePhotoDraft()}
                className="px-3 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted disabled:opacity-40"
              >
                暫存草稿
              </button>
            )}
            <button
              type="button"
              disabled={!file || busy}
              onClick={handleUpload}
              className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-40"
            >
              {busy
                ? uploadElapsed > 0
                  ? `上傳中（${uploadElapsed} 秒）...`
                  : "上傳中..."
                : !isOnline
                  ? "暫存本機草稿"
                  : "上傳照片"}
            </button>
          </div>
          </>
        )}
      </Dialog>

      {annotating && previewUrl && (
        <PhotoAnnotator
          open={true}
          imageUrl={previewUrl}
          initialData={annotation}
          defaultLocationCode={locationCode ?? caseNo}
          onCancel={() => setAnnotating(false)}
          onSave={async (data) => {
            setAnnotation(data);
            setAnnotating(false);
            if (data.annotatedDataUrl) {
              const res = await fetch(data.annotatedDataUrl);
              const blob = await res.blob();
              const annotatedFile = new File([blob], `annotated-${Date.now()}.jpg`, {
                type: "image/jpeg",
              });
              setFile(annotatedFile);
              setPreviewUrl(data.annotatedDataUrl);
            }
          }}
        />
      )}
    </>
  );
}
