import { useEffect, useMemo, useState } from "react";
import { analyzePhotoWithAi, attachCaseLocation, createCase, getDisplayName, getProjectName, getRole, listLocations, uploadEvidence } from "../api";
import { resizeImageForAi } from "../utils/imageResize";
import type { LocationItem } from "../types";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PhotoAnnotator } from "../components/PhotoAnnotator";
import { QuickReportLocationSection } from "../components/QuickReportLocationSection";
import { QuickReportPhotosSection, type QuickReportPhotoItem } from "../components/QuickReportPhotosSection";
import { StitchSelect } from "../components/StitchSelect";
import { useI18n } from "../i18n";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { useElapsedTimer } from "../hooks/useElapsedTimer";
import {
  compressImageForDraft,
  isLikelyNetworkError,
  saveOfflineDraft,
  type OfflinePhotoPhase,
} from "../lib/offlineDrafts";
import { saveRecentLocationId } from "../utils/locationHelpers";
import { compositeWhiteboardPhoto, prepareOriginalPhoto } from "../utils/whiteboardCompositor";

const SYMPTOMS = ["漏水", "功能異常", "破損", "收尾整理不良", "未施作／遺漏", "其他"];
const TRADES = ["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"];
const URGENCY_OPTIONS = ["一般", "緊急", "立即停工"];

export default function QuickReport() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const [existingLocations, setExistingLocations] = useState<LocationItem[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [locationMode, setLocationMode] = useState<"select" | "unknown">("select");
  const [locationQuery, setLocationQuery] = useState("");
  const [locationDetailNote, setLocationDetailNote] = useState("");
  const [unknownLocationDesc, setUnknownLocationDesc] = useState("");
  const [photos, setPhotos] = useState<QuickReportPhotoItem[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [reporterParty, setReporterParty] = useState("乙方");
  const [symptom, setSymptom] = useState("漏水");
  const [trade, setTrade] = useState("");
  const [priority, setPriority] = useState("一般");
  const [showMore, setShowMore] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiOverwriteFields, setAiOverwriteFields] = useState<string[] | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const submitElapsed = useElapsedTimer(busy);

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
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [initialHydratedLocationId, setInitialHydratedLocationId] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const isDirty =
    !submitted &&
    (photos.length > 0 ||
      selectedLocationId !== initialHydratedLocationId ||
      Boolean(locationQuery.trim() || locationDetailNote.trim() || unknownLocationDesc.trim()) ||
      Boolean(description.trim()) ||
      reporterParty !== "乙方" ||
      symptom !== "漏水" ||
      Boolean(trade) ||
      priority !== "一般");
  useDirtyExitGuard(isDirty);

  const fetchLocations = () => {
    setLocationsLoading(true);
    setLocationsError(null);
    listLocations()
      .then((locs) => {
        setExistingLocations(locs);
        const paramLoc = searchParams.get("loc")?.trim();
        if (paramLoc) {
          const match = locs.find(
            (l) =>
              l.id === paramLoc ||
              (l.drawing_code && l.drawing_code.toLowerCase() === paramLoc.toLowerCase())
          );
          if (match) {
            setSelectedLocationId(match.id);
            setInitialHydratedLocationId(match.id);
            setLocationMode("select");
          }
        }
      })
      .catch((e) => {
        setLocationsError(`區域清單載入失敗（${(e as Error)?.message ?? e}）`);
      })
      .finally(() => {
        setLocationsLoading(false);
      });
  };

  useEffect(() => {
    fetchLocations();
  }, [searchParams]);

  const selectedLocation = useMemo(
    () => existingLocations.find((l) => l.id === selectedLocationId),
    [existingLocations, selectedLocationId]
  );

  const defaultBoardLocation = useMemo(() => {
    if (locationMode === "select" && selectedLocation) {
      return [selectedLocation.drawing_code, selectedLocation.name].filter(Boolean).join(" ") +
        (locationDetailNote.trim() ? ` ${locationDetailNote.trim()}` : "");
    }
    return unknownLocationDesc.trim();
  }, [locationMode, selectedLocation, locationDetailNote, unknownLocationDesc]);

  const onPickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const prepared = await Promise.all(
      Array.from(files).map(async (f) => {
        const res = await prepareOriginalPhoto(f);
        return {
          file: res.originalFile,
          originalFile: res.originalFile,
          previewUrl: res.previewUrl,
          phase: "before",
          capturedAt: res.capturedAt,
          capturedAtSource: res.capturedAtSource,
          boardLocation: "",
          boardSummary: "",
        } satisfies QuickReportPhotoItem;
      }),
    );
    setPhotos((prev) => {
      const next = [...prev, ...prepared];
      setActivePhotoIdx(next.length - 1);
      return next;
    });
  };

  const isGuest = !getRole();
  const hasLocation =
    locationMode === "select"
      ? Boolean(selectedLocationId)
      : Boolean(unknownLocationDesc.trim());
  const missing: string[] = [];
  if (photos.length === 0) missing.push("現場照片");
  if (!hasLocation) missing.push(locationMode === "select" ? "位置（區域名稱／編號）" : "位置描述");
  if (!description.trim()) missing.push("缺失描述");

  const saveAsOfflineDraft = async (reason?: string) => {
    setTriedSubmit(true);
    if (missing.length > 0) return;
    setBusy(true);
    setMsg(null);
    try {
      const locationDetail =
        locationMode === "unknown"
          ? `${unknownLocationDesc.trim()}（位置待確認）`
          : locationDetailNote.trim() || null;
      const draftPhotos = await Promise.all(
        photos.map(async (p, idx) => {
          const compressed = await compressImageForDraft(p.file);
          return {
            id: `p_${Date.now()}_${idx}`,
            name: compressed.name,
            type: compressed.type,
            phase: p.phase as OfflinePhotoPhase,
            blob: compressed.blob,
            uploaded: false,
          };
        }),
      );
      await saveOfflineDraft({
        id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        kind: "quick_report",
        createdAt: new Date().toISOString(),
        status: "pending",
        payload: {
          description: description.trim(),
          trade_id: trade || null,
          symptom_id: symptom || null,
          priority,
          reporter_party_id: reporterParty,
          location_id: locationMode === "select" ? selectedLocationId : undefined,
          location_code:
            locationMode === "select"
              ? selectedLocation?.drawing_code || undefined
              : undefined,
          location_detail: locationDetail,
          locationLabel:
            locationMode === "select"
              ? selectedLocation?.name ?? selectedLocation?.drawing_code ?? undefined
              : unknownLocationDesc.trim() || undefined,
        },
        photos: draftPhotos,
      });
      setPhotos([]);
      setDescription("");
      setLocationDetailNote("");
      setUnknownLocationDesc("");
      setTriedSubmit(false);
      setMsg(reason ?? "已暫存至本機離線草稿，待恢復網路後可於上方橫幅一鍵上傳。");
    } catch (err) {
      setMsg(`暫存草稿失敗：${(err as Error)?.message ?? err}`);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setTriedSubmit(true);
    if (missing.length > 0) {
      return;
    }
    if (!isOnline) {
      await saveAsOfflineDraft("目前無網路連線，已自動暫存至本機草稿，待有訊號時可一鍵續傳。");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const locationDetail =
        locationMode === "unknown"
          ? `${unknownLocationDesc.trim()}（位置待確認）`
          : locationDetailNote.trim() || null;

      const r = await createCase({
        description: description.trim(),
        trade_id: trade || null,
        symptom_id: symptom || null,
        priority,
        reporter_party_id: reporterParty,
        location_id: locationMode === "select" ? selectedLocationId : undefined,
        location_code:
          locationMode === "select"
            ? selectedLocation?.drawing_code || undefined
            : undefined,
        location_detail: locationDetail,
        status: "new",
      });
      const caseId = r.data.id;

      if (locationMode === "select" && selectedLocationId) {
        saveRecentLocationId(selectedLocationId);
        await attachCaseLocation(caseId, { location_id: selectedLocationId, is_primary: true });
      }

      const projectName = getProjectName();
      const reporter = getDisplayName() ?? "system";
      for (const p of photos) {
        const boardLocation = (p.boardLocation || p.annotationData?.boardLocation || defaultBoardLocation).trim();
        const boardSummary = (p.boardSummary || p.annotationData?.boardSummary || description).trim();
        const shouldComposite = p.annotationData?.includeMetaOverlay !== false;
        const source = p.annotationData?.annotatedDataUrl ?? p.originalFile;
        const watermarkedFile = shouldComposite
          ? (
              await compositeWhiteboardPhoto(source, {
                projectName,
                reporter,
                capturedAt: p.capturedAt,
                capturedAtSource: p.capturedAtSource,
                location: boardLocation,
                summary: boardSummary,
              })
            ).watermarkedFile
          : p.originalFile;
        await uploadEvidence({
          caseId,
          originalFile: p.originalFile,
          watermarkedFile,
          phase: p.phase,
          caption: boardSummary || undefined,
          boardLocation,
          boardSummary,
        });
      }

      setSubmitted(true);
      navigate(isGuest ? "/portal" : `/cases/${caseId}`, { replace: true });
    } catch (e) {
      if (isLikelyNetworkError(e)) {
        await saveAsOfflineDraft("網路連線中斷，已自動暫存至本機草稿，待有訊號時可一鍵續傳。");
        return;
      }
      setMsg(`建立失敗：${(e as Error)?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-28 max-w-xl lg:max-w-3xl mx-auto space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to={isGuest || getRole() === "third_party" ? "/portal" : getRole() === "pm" || getRole() === "admin" ? "/" : "/tasks"}
            className="min-h-[48px] px-2 inline-flex items-center text-primary font-medium"
          >
            ← {t("report.back")}
          </Link>
          <h1 className="text-xl font-bold tracking-[-0.022em] text-ink">{t("report.title")}</h1>
        </div>
      </div>

      {msg && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-sm font-medium border ${
            msg.includes("暫存至本機")
              ? "bg-success-bg border-success/30 text-success"
              : "bg-danger-bg border-danger/30 text-danger"
          }`}
        >
          {msg}
        </div>
      )}

      <QuickReportPhotosSection
        photos={photos}
        activePhotoIdx={activePhotoIdx}
        defaultLocation={defaultBoardLocation}
        defaultSummary={description}
        canAnalyzeWithAi={getRole() !== "contractor"}
        aiBusy={aiBusy}
        onAnalyzeWithAi={() => {
          const targetPhoto = photos[activePhotoIdx] ?? photos[0];
          if (!targetPhoto || aiBusy) return;
          const filled = [
            description.trim() ? "缺失描述" : null,
            trade ? "工種" : null,
            symptom ? "現象" : null,
          ].filter((v): v is string => Boolean(v));
          if (filled.length > 0) {
            setAiOverwriteFields(filled);
            return;
          }
          void (async () => {
            setAiBusy(true);
            setMsg(null);
            try {
              const resized = await resizeImageForAi(targetPhoto.originalFile);
              const res = await analyzePhotoWithAi({
                image_base64: resized.base64,
                mime_type: resized.mimeType,
                note: description.trim() || undefined,
                trade_id: trade || undefined,
              });
              if (!res.ok) {
                setMsg(res.fallback_reason === "vision_disabled" ? "AI 照片分析目前已停用，請手動填寫。" : "AI 暫時無法分析，請直接手動填寫送出。");
                return;
              }
              if (!description.trim() && res.description) setDescription(res.description);
              if (!trade && res.trade_id && TRADES.includes(res.trade_id)) setTrade(res.trade_id);
              if (!symptom && res.symptom_id && SYMPTOMS.includes(res.symptom_id)) setSymptom(res.symptom_id);
              if (res.priority === "urgent" && priority === "一般") setPriority("緊急");
            } catch (err) {
              setMsg(`AI 分析略過（不影響送出）：${err instanceof Error ? err.message : "連線失敗"}`);
            } finally {
              setAiBusy(false);
            }
          })();
        }}
        onSelectActivePhoto={setActivePhotoIdx}
        onPickFiles={(fl) => void onPickFiles(fl)}
        onEditPhoto={setEditingIdx}
        onRemovePhoto={(idx) => {
          setPhotos((prev) => {
            const target = prev[idx];
            if (target?.previewUrl.startsWith("blob:")) URL.revokeObjectURL(target.previewUrl);
            const next = prev.filter((_, i) => i !== idx);
            setActivePhotoIdx((cur) => Math.min(cur, Math.max(0, next.length - 1)));
            return next;
          });
        }}
        onUpdatePhotoMeta={(idx, patch) => {
          setPhotos((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
        }}
      />

      {/* 2. 位置（名稱／編號雙向搜尋 + 樓層分區篩選 + 不知道編號可先填描述） */}
      <QuickReportLocationSection
        existingLocations={existingLocations}
        locationsLoading={locationsLoading}
        locationsError={locationsError}
        onRetryLoadLocations={fetchLocations}
        selectedLocation={selectedLocation}
        selectedLocationId={selectedLocationId}
        onSelectLocationId={setSelectedLocationId}
        locationMode={locationMode}
        onLocationModeChange={setLocationMode}
        locationQuery={locationQuery}
        onLocationQueryChange={setLocationQuery}
        locationDetailNote={locationDetailNote}
        onLocationDetailNoteChange={setLocationDetailNote}
        unknownLocationDesc={unknownLocationDesc}
        onUnknownLocationDescChange={setUnknownLocationDesc}
      />

      {/* 3. 核心必填：缺失描述 & 提出方 */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-4">
        <div className="space-y-1.5">
          <label className="block text-sm font-semibold text-ink">
            缺失描述 <span className="text-danger">*</span>
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="一句話說明問題（可描述多句細節）"
            className="w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none field-sizing-content min-h-[4.5rem]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-semibold text-ink">
            提出方
          </label>
          <StitchSelect
            ariaLabel="提出方"
            value={reporterParty}
            onChange={setReporterParty}
            buttonClassName="h-12 px-3 text-base"
            options={[
              { value: "乙方", label: "乙方" },
              { value: "甲方", label: "甲方" },
              { value: "監造", label: "監造" },
              { value: "平行包", label: "平行包" },
            ]}
          />
        </div>
      </section>

      {/* 4. 折疊區「事後再補」 */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card">
        <button
          type="button"
          onClick={() => setShowMore(!showMore)}
          className="w-full min-h-[48px] px-4 rounded-3xl flex items-center justify-between text-sm font-semibold text-ink-muted hover:bg-surface-muted"
        >
          <span>事後再補（緊急程度、工種、現象）</span>
          <span className="material-symbols-outlined text-[20px] text-ink-muted">
            {showMore ? "expand_less" : "expand_more"}
          </span>
        </button>

        {showMore && (
          <div className="p-4 pt-0 space-y-3 border-t border-border/50">
            <div className="space-y-1.5 pt-3">
              <label className="block text-sm font-semibold text-ink">
                緊急程度
              </label>
              <StitchSelect
                ariaLabel="緊急程度"
                value={priority}
                onChange={setPriority}
                buttonClassName="h-12 px-3 text-base"
                options={URGENCY_OPTIONS.map((opt) => ({ value: opt, label: opt }))}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-ink">
                工種
              </label>
              <StitchSelect
                ariaLabel="工種"
                value={trade}
                onChange={setTrade}
                buttonClassName="h-12 px-3 text-base"
                options={[
                  { value: "", label: "未指定" },
                  ...TRADES.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-ink">
                現象
              </label>
              <StitchSelect
                ariaLabel="現象"
                value={symptom}
                onChange={setSymptom}
                buttonClassName="h-12 px-3 text-base"
                options={SYMPTOMS.map((s) => ({ value: s, label: s }))}
              />
            </div>
          </div>
        )}
      </section>

      {/* 5. 送出按鈕區（置於表單底部，不被手機導覽列遮擋） */}
      <div className="pt-2 pb-24 md:pb-8">
        <div className="max-w-xl lg:max-w-3xl mx-auto space-y-2">
          {triedSubmit && missing.length > 0 && (
            <p className="text-xs font-medium text-danger text-center">
              還缺：{missing.join(" / ")}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveAsOfflineDraft()}
              className="sm:w-44 min-h-[48px] px-4 rounded-2xl border border-border bg-surface hover:bg-surface-muted font-semibold text-sm text-ink transition-colors disabled:opacity-50"
            >
              暫存本機草稿
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={submit}
              className={`flex-1 min-h-[48px] rounded-2xl font-semibold text-base text-white transition-[background-color,transform] active:scale-[0.98] apple-ease ${
                missing.length > 0 || busy
                  ? "bg-surface-muted text-ink-muted border border-border cursor-not-allowed"
                  : "bg-primary hover:bg-primary-hover"
              }`}
            >
              {busy
                ? submitElapsed > 0
                  ? `${t("report.submitting")}（已耗時 ${submitElapsed} 秒）`
                  : t("report.submitting")
                : !isOnline
                  ? "無網路：暫存本機草稿"
                  : t("report.submit")}
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(aiOverwriteFields)}
        title="覆蓋現有欄位內容？"
        description={`以下欄位已有內容：${(aiOverwriteFields ?? []).join("、")}。重新呼叫 AI 分析會消耗 Token 並覆蓋現有內容，確定要繼續嗎？`}
        confirmLabel="呼叫 AI 並覆蓋"
        cancelLabel="取消"
        onCancel={() => setAiOverwriteFields(null)}
        onConfirm={() => {
          setAiOverwriteFields(null);
          const targetPhoto = photos[activePhotoIdx] ?? photos[0];
          if (!targetPhoto || aiBusy) return;
          setAiBusy(true);
          setMsg(null);
          void (async () => {
            try {
              const resized = await resizeImageForAi(targetPhoto.originalFile);
              const res = await analyzePhotoWithAi({
                image_base64: resized.base64,
                mime_type: resized.mimeType,
                note: description.trim() || undefined,
                trade_id: trade || undefined,
              });
              if (!res.ok) {
                setMsg(res.fallback_reason === "vision_disabled" ? "AI 照片分析目前已停用，請手動填寫。" : "AI 暫時無法分析，請直接手動填寫送出。");
                return;
              }
              if (res.description) setDescription(res.description);
              if (res.trade_id && TRADES.includes(res.trade_id)) setTrade(res.trade_id);
              if (res.symptom_id && SYMPTOMS.includes(res.symptom_id)) setSymptom(res.symptom_id);
              if (res.priority === "urgent") setPriority("緊急");
              else if (res.priority === "low") setPriority("低");
              else if (res.priority === "general") setPriority("一般");
            } catch (err) {
              setMsg(`AI 分析略過（不影響送出）：${err instanceof Error ? err.message : "連線失敗"}`);
            } finally {
              setAiBusy(false);
            }
          })();
        }}
      />

      {/* 非破壞性照片標註編輯器 */}
      {editingIdx !== null && photos[editingIdx] && (
        <PhotoAnnotator
          open={true}
          imageUrl={photos[editingIdx].previewUrl}
          initialData={photos[editingIdx].annotationData}
          defaultLocationCode={
            selectedLocation?.drawing_code ||
            selectedLocation?.name ||
            unknownLocationDesc.trim() ||
            undefined
          }
          onCancel={() => setEditingIdx(null)}
          onSave={(data) => {
            setPhotos((prev) =>
              prev.map((item, i) =>
                i === editingIdx
                  ? {
                      ...item,
                      annotationData: data,
                      boardLocation: data.boardLocation ?? item.boardLocation,
                      boardSummary: data.boardSummary ?? item.boardSummary,
                    }
                  : item,
              ),
            );
            setEditingIdx(null);
          }}
        />
      )}
    </div>
  );
}
