import { useEffect, useRef, useState } from "react";
import {
  analyzePhotoWithAi,
  fetchEvidenceOriginalBlob,
  getDisplayName,
  getProjectName,
  getRole,
  updateEvidenceWhiteboard,
} from "../api";
import { useI18n } from "../i18n";
import type { BoardMetadata, EvidenceItem } from "../types";
import { formatTaipeiDateTime } from "../utils/exif";
import { compositeWhiteboardPhoto } from "../utils/whiteboardCompositor";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { PhotoAnnotator } from "./PhotoAnnotator";
import { WhiteboardMetadataFields } from "./WhiteboardMetadataFields";

interface PhotoWhiteboardModalProps {
  evidence: EvidenceItem | null;
  defaultLocation: string;
  onClose: () => void;
  onSaved: () => void;
  onError?: (msg: string) => void;
}

export function PhotoWhiteboardModal({
  evidence,
  defaultLocation,
  onClose,
  onSaved,
  onError,
}: PhotoWhiteboardModalProps) {
  const { t } = useI18n();
  const [origBlob, setOrigBlob] = useState<Blob | null>(null);
  const [origUrl, setOrigUrl] = useState<string | null>(null);
  const [annotatedDataUrl, setAnnotatedDataUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [location, setLocation] = useState("");
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiHint, setAiHint] = useState<string | null>(null);
  const [confirmAiOverwrite, setConfirmAiOverwrite] = useState(false);
  const initialMetaRef = useRef<{ location: string; summary: string } | null>(null);
  const canUseAi = getRole() !== "contractor";

  const lockedMeta: Omit<BoardMetadata, "location" | "summary"> = {
    projectName: evidence?.board_metadata?.projectName ?? getProjectName(),
    reporter:
      evidence?.uploaded_by_name ||
      evidence?.board_metadata?.reporter_name ||
      evidence?.board_metadata?.reporter ||
      evidence?.uploaded_by ||
      getDisplayName() ||
      "—",
    capturedAt: evidence?.board_metadata?.capturedAt ?? evidence?.taken_at ?? formatTaipeiDateTime(),
    capturedAtSource:
      evidence?.board_metadata?.capturedAtSource ??
      (evidence?.time_source === "exif" ? "exif" : "upload"),
  };

  useEffect(() => {
    if (!evidence) {
      initialMetaRef.current = null;
      setOrigBlob(null);
      setOrigUrl(null);
      setAnnotatedDataUrl(null);
      setPreviewUrl(null);
      setLoadError(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    const initLocation = evidence.board_metadata?.location?.trim() || defaultLocation;
    const initSummary = evidence.board_metadata?.summary?.trim() || evidence.caption?.trim() || "";
    initialMetaRef.current = { location: initLocation, summary: initSummary };
    setLoading(true);
    setLoadError(null);
    setAiHint(null);
    setConfirmAiOverwrite(false);
    setAnnotatedDataUrl(null);
    setLocation(initLocation);
    setSummary(initSummary);

    fetchEvidenceOriginalBlob(evidence.id)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setOrigBlob(blob);
        setOrigUrl(createdUrl);
      })
      .catch((e) => {
        if (!active) return;
        setLoadError(String((e as Error)?.message ?? e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [evidence?.id, defaultLocation]);

  useEffect(() => {
    if (!evidence || (!origBlob && !annotatedDataUrl)) return;
    let cancelled = false;
    const source = annotatedDataUrl ?? origBlob!;
    const timer = window.setTimeout(() => {
      compositeWhiteboardPhoto(source, { ...lockedMeta, location, summary })
        .then(({ dataUrl }) => {
          if (!cancelled) setPreviewUrl(dataUrl);
        })
        .catch(() => {});
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [evidence?.id, origBlob, annotatedDataUrl, location, summary]);

  const runAiAnalyze = async () => {
    if (!evidence || aiBusy) return;
    setAiBusy(true);
    setAiHint(null);
    try {
      const res = await analyzePhotoWithAi({
        evidence_id: evidence.id,
        note: location.trim() || undefined,
      });
      if (!res.ok) {
        setAiHint(res.fallback_reason === "vision_disabled" ? "AI 照片分析目前已停用，請手動填寫。" : "AI 暫時無法分析，請直接手動填寫。");
        return;
      }
      if (res.description) {
        setSummary(res.description);
        setAiHint("已填入 AI 建議說明，請確認後點擊「儲存小白板」。");
      } else {
        setAiHint("AI 未能辨識出明確說明，請手動填寫。");
      }
    } catch (err) {
      setAiHint(`AI 分析無法取得：${err instanceof Error ? err.message : "未知錯誤"}`);
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiClick = () => {
    if (!evidence || aiBusy) return;
    if (summary.trim()) {
      setConfirmAiOverwrite(true);
      return;
    }
    void runAiAnalyze();
  };

  const handleSave = async () => {
    if (!evidence || (!origBlob && !annotatedDataUrl)) return;
    setSaving(true);
    try {
      const source = annotatedDataUrl ?? origBlob!;
      const { watermarkedFile } = await compositeWhiteboardPhoto(source, {
        ...lockedMeta,
        location,
        summary,
      });
      await updateEvidenceWhiteboard(evidence.id, {
        watermarkedFile,
        location: location.trim(),
        summary: summary.trim(),
      });
      onSaved();
      onClose();
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      setLoadError(msg);
      onError?.(msg);
    } finally {
      setSaving(false);
    }
  };

  const isDirty =
    Boolean(evidence && initialMetaRef.current) &&
    !saving &&
    (location !== initialMetaRef.current!.location ||
      summary !== initialMetaRef.current!.summary ||
      Boolean(annotatedDataUrl));

  return (
    <>
      <Dialog
        open={Boolean(evidence)}
        onClose={onClose}
        dirty={isDirty}
        dirtyConfirmMessage="電子小白板有尚未儲存的修改（含 AI 生成內容或圖片標註），確定要放棄並關閉嗎？"
        closeOnBackdropClick={!saving && !aiBusy}
        closeOnEscape={!annotating && !confirmAiOverwrite && !saving && !aiBusy}
        ariaLabelledBy="photo-whiteboard-title"
        panelClassName="w-full max-w-xl bg-surface rounded-3xl border border-border/80 apple-shadow-float max-h-[88dvh] flex flex-col overflow-hidden"
      >
        {({ requestClose }) => (
          <>
            <div className="shrink-0 px-5 pt-5 pb-3 border-b border-border flex items-center justify-between gap-2">
              <h3 id="photo-whiteboard-title" className="text-base font-bold text-ink">{t("whiteboard.title")}</h3>
              <button
                type="button"
                aria-label="關閉"
                disabled={saving || aiBusy}
                onClick={requestClose}
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-surface-muted text-ink-muted inline-flex items-center justify-center disabled:opacity-40"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
              {loading ? (
                <div className="py-12 text-center text-sm text-ink-muted">載入原始底圖中...</div>
              ) : loadError && !previewUrl ? (
                <div className="rounded-xl border border-danger/40 bg-danger/10 text-danger text-sm px-3 py-2">{loadError}</div>
              ) : (
                <>
                  {previewUrl && (
                    <div className="rounded-xl border border-border overflow-hidden bg-surface-muted">
                      <img src={previewUrl} alt={t("whiteboard.title")} className="w-full max-h-[45dvh] object-contain mx-auto" />
                    </div>
                  )}
                  {origUrl && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {canUseAi && (
                        <button
                          type="button"
                          disabled={loading || saving || aiBusy}
                          aria-busy={aiBusy}
                          onClick={handleAiClick}
                          className="min-h-[40px] px-3 rounded-xl border border-primary/40 bg-primary-light/60 hover:bg-primary-light text-primary text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <span className={`material-symbols-outlined !text-[16px] ${aiBusy ? "animate-spin" : ""}`}>
                            {aiBusy ? "progress_activity" : "auto_awesome"}
                          </span>
                          <span className={aiBusy ? "animate-pulse" : undefined}>{aiBusy ? "AI 生成中..." : "AI 生成說明"}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving || aiBusy}
                        onClick={() => setAnnotating(true)}
                        className="min-h-[40px] px-3 rounded-xl border border-primary/40 bg-surface hover:bg-primary-light text-primary text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <span className="material-symbols-outlined !text-[16px]">edit</span>
                        <span>重新標註底圖</span>
                      </button>
                    </div>
                  )}
                  {aiHint && (
                    <div className="rounded-xl border border-primary/30 bg-primary-light/40 text-ink text-xs px-3 py-2">
                      {aiHint}
                    </div>
                  )}
                  <WhiteboardMetadataFields
                    projectName={lockedMeta.projectName}
                    reporter={lockedMeta.reporter}
                    capturedAt={lockedMeta.capturedAt}
                    capturedAtSource={lockedMeta.capturedAtSource}
                    location={location}
                    onLocationChange={setLocation}
                    summary={summary}
                    onSummaryChange={setSummary}
                  />
                  {loadError && (
                    <div className="rounded-xl border border-danger/40 bg-danger/10 text-danger text-xs px-3 py-2">{loadError}</div>
                  )}
                </>
              )}
            </div>

            <div className="shrink-0 px-5 py-4 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                disabled={saving || aiBusy}
                onClick={requestClose}
                className="min-h-[44px] px-4 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted disabled:opacity-40"
              >
                取消
              </button>
              <button
                type="button"
                disabled={loading || saving || aiBusy || (!origBlob && !annotatedDataUrl)}
                aria-busy={saving}
                onClick={() => void handleSave()}
                className="min-h-[44px] px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-[background-color,transform] active:scale-[0.98] apple-ease disabled:opacity-40"
              >
                {saving && <span className="material-symbols-outlined !text-[16px] animate-spin">progress_activity</span>}
                <span>{saving ? t("whiteboard.saving") : "儲存小白板"}</span>
              </button>
            </div>
          </>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmAiOverwrite}
        title="覆蓋現有小白板說明？"
        description="目前的「缺失說明」已有內容，重新呼叫 AI 分析會消耗 Token 並覆蓋現有說明，確定要繼續嗎？"
        confirmLabel="呼叫 AI 並覆蓋"
        cancelLabel="取消"
        onCancel={() => setConfirmAiOverwrite(false)}
        onConfirm={() => {
          setConfirmAiOverwrite(false);
          void runAiAnalyze();
        }}
      />

      {annotating && origUrl && (
        <PhotoAnnotator
          open={true}
          imageUrl={origUrl}
          initialData={{
            annotations: [],
            boardLocation: location,
            boardSummary: summary,
            includeMetaOverlay: true,
          }}
          defaultLocationCode={location}
          onCancel={() => setAnnotating(false)}
          onSave={(data) => {
            if (data.annotatedDataUrl) setAnnotatedDataUrl(data.annotatedDataUrl);
            if (data.boardLocation !== undefined) setLocation(data.boardLocation);
            if (data.boardSummary !== undefined) setSummary(data.boardSummary);
            setAnnotating(false);
          }}
        />
      )}
    </>
  );
}
