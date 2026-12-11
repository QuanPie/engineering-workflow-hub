import { useEffect, useRef, useState } from "react";
import { uploadEvidence } from "../api";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { PhotoAnnotator, type PhotoAnnotationData } from "./PhotoAnnotator";
import { StitchSelect } from "./StitchSelect";

export type PhotoPhase = "before" | "during" | "after";

interface PhotoUploadModalProps {
  open: boolean;
  caseId: string;
  caseNo: string;
  actor: string;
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
  actor,
  defaultPhase = "before",
  locationCode,
  onClose,
  onUploaded,
  onError,
}: PhotoUploadModalProps) {
  const [phase, setPhase] = useState<PhotoPhase>(defaultPhase);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [annotation, setAnnotation] = useState<PhotoAnnotationData | undefined>(undefined);
  const [annotating, setAnnotating] = useState(false);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setPhase(defaultPhase);
    }
  }, [open, defaultPhase]);

  useEscapeKey(open && !annotating, onClose);

  if (!open) return null;

  const handleUpload = async () => {
    if (!file) return;
    setBusy(true);
    try {
      await uploadEvidence({
        caseId,
        file,
        phase,
        caption: caption.trim() || undefined,
        uploaded_by: actor,
      });
      setFile(null);
      setPreviewUrl(null);
      setAnnotation(undefined);
      setCaption("");
      onUploaded(phase);
      onClose();
    } catch (e) {
      onError?.(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
        >
          <h3 className="text-lg font-bold text-ink">上傳照片 — {caseNo}</h3>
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
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setAnnotation(undefined);
                  setPreviewUrl(f ? URL.createObjectURL(f) : null);
                }}
                className="w-full text-xs text-ink-muted"
              />
            </div>
            {previewUrl && (
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-surface-muted/70 border border-border">
                <img
                  src={previewUrl}
                  alt="待上傳預覽"
                  className="w-16 h-16 object-cover rounded border border-border bg-white shrink-0"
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
                  className="h-9 px-3 rounded-lg border border-primary/40 bg-surface hover:bg-primary-light text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <span className="material-symbols-outlined !text-[15px]">edit</span>
                  <span>標註</span>
                </button>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">照片說明（選填）</label>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="例如：填縫完工近照"
                className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!file || busy}
              onClick={handleUpload}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-40"
            >
              {busy ? "上傳中..." : "上傳照片"}
            </button>
          </div>
        </div>
      </div>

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
