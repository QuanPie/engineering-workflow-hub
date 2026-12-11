import { useEffect, useRef, useState } from "react";
import { getCase, submitCase, toEvidenceUrl, updateEvidenceLink, uploadEvidence } from "../api";
import type { CaseDetail } from "../types";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PhotoUploadModal } from "../components/PhotoUploadModal";

const PHASES: { key: "before" | "during" | "after"; label: string }[] = [
  { key: "before", label: "改善前" },
  { key: "during", label: "施作中" },
  { key: "after", label: "改善後" },
];

const PHASE_LABEL: Record<string, string> = {
  before: "改善前",
  during: "施作中",
  after: "改善後",
};

export default function SubmitVerification() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [c, setC] = useState<CaseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [noBeforeReason, setNoBeforeReason] = useState("");
  const [showBeforeReason, setShowBeforeReason] = useState(false);
  const [contractorReportedAt, setContractorReportedAt] = useState("");
  const [uploadPhase, setUploadPhase] = useState<"before" | "during" | "after">("after");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [uploadAnnotation, setUploadAnnotation] = useState<PhotoAnnotationData | undefined>(undefined);
  const [annotating, setAnnotating] = useState(false);
  const [uploadCaption, setUploadCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const actor = localStorage.getItem("eng_actor") ?? "engineer";

  const load = () => {
    if (!id) return;
    getCase(id)
      .then((data) => {
        setC(data);
        setNoBeforeReason(data.no_before_photo_reason ?? "");
        setContractorReportedAt(data.contractor_reported_at ?? "");
      })
      .catch((e) => setError(String((e as Error)?.message ?? e)));
  };

  useEffect(() => {
    load();
  }, [id]);

  // 浮動提示 30 秒自動清除
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), 30000);
    return () => window.clearTimeout(t);
  }, [msg]);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 30000);
    return () => window.clearTimeout(t);
  }, [error]);

  if (error && !c) {
    return (
      <div className="p-6 text-[#BA1A1A] bg-[#FFDAD6] rounded-xl text-sm">
        載入失敗：{error}
      </div>
    );
  }
  if (!c) return <div className="p-6 text-[#424750] text-sm">載入中...</div>;

  const activeEvidences = (c.evidences ?? []).filter((e) => !e.voided);
  const hasBeforePhoto = activeEvidences.some((e) => e.phase === "before");
  const beforeOk = hasBeforePhoto || noBeforeReason.trim().length > 0;
  const afterOk = activeEvidences.some((e) => e.phase === "after");
  const complete = beforeOk && afterOk;
  const readyCount = (beforeOk ? 1 : 0) + (afterOk ? 1 : 0);

  const missingList: string[] = [];
  if (!beforeOk) missingList.push("改善前照片（或填寫略過理由）");
  if (!afterOk) missingList.push("改善後照片");

  const handleUpload = async () => {
    if (!uploadFile) return;
    setBusy(true);
    setError(null);
    try {
      await uploadEvidence({
        caseId: c.id,
        file: uploadFile,
        phase: uploadPhase,
        caption: uploadCaption || undefined,
        uploaded_by: localStorage.getItem("eng_actor") ?? localStorage.getItem("eng_id") ?? "engineer",
      });
      setUploadFile(null);
      setUploadPreviewUrl(null);
      setUploadAnnotation(undefined);
      setUploadCaption("");
      setMsg(`已上傳${PHASE_LABEL[uploadPhase]}照片`);
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const handlePhaseChange = async (evidenceId: string, phase: "before" | "during" | "after") => {
    setError(null);
    try {
      await updateEvidenceLink(evidenceId, {
        case_id: c.id,
        phase,
        changed_by: localStorage.getItem("eng_actor") ?? "engineer",
      });
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  const handleRepToggle = async (evidenceId: string, current: number) => {
    setError(null);
    try {
      await updateEvidenceLink(evidenceId, {
        case_id: c.id,
        is_representative: !current,
        changed_by: localStorage.getItem("eng_actor") ?? "engineer",
      });
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  };

  const doSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      await submitCase(c.id, {
        no_before_photo_reason: hasBeforePhoto ? undefined : noBeforeReason.trim(),
        contractor_reported_at: contractorReportedAt || undefined,
        changed_by: localStorage.getItem("eng_actor") ?? localStorage.getItem("eng_id") ?? "engineer",
      });
      navigate(`/cases/${c.id}`);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-44 md:pb-32 max-w-xl mx-auto space-y-5">
      {/* 浮動操作提示 Dialog（無邊框半透明模糊，30 秒自動清除） */}
      {(msg || error) && (
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
          {msg && (
            <div
              role="status"
              className="pointer-events-auto bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
            >
              <span className="material-symbols-outlined text-success !text-[20px] shrink-0 mt-0.5">
                check_circle
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-success">{msg}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">30 秒後自動關閉</div>
              </div>
              <button
                type="button"
                onClick={() => setMsg(null)}
                aria-label="關閉提示"
                className="text-ink-muted hover:text-ink p-0.5 shrink-0"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="pointer-events-auto bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
            >
              <span className="material-symbols-outlined text-danger !text-[20px] shrink-0 mt-0.5">
                error
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-danger">{error}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">30 秒後自動關閉</div>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="關閉錯誤"
                className="text-ink-muted hover:text-ink p-0.5 shrink-0"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Stitch M4 Top Bar */}
      <div className="flex items-center gap-3">
        <Link
          to={`/cases/${c.id}`}
          className="min-h-[44px] px-2 inline-flex items-center gap-1 text-[#1E4F8A] font-medium text-sm shrink-0"
        >
          <span className="material-symbols-outlined !text-[18px]">arrow_back</span>
          <span>返回</span>
        </Link>
        <h1 className="text-lg sm:text-xl font-bold text-[#121C2A] truncate font-mono-num">
          提交 #{c.case_no} 給工程主管驗證
        </h1>
      </div>

      {/* 1. 提交前檢核（Stitch M4 Required Checklist Card） */}
      <section className="bg-white rounded-xl border border-[#C3C6D1] shadow-sm p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#121C2A]">提交前檢核</h2>
          <span className="font-mono-num text-xs font-semibold text-[#424750]">
            {readyCount}/2 已備齊
          </span>
        </div>

        {/* Item 1: 改善前照片 */}
        <div className="border border-[#C3C6D1] rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`material-symbols-outlined !text-[20px] ${
                  beforeOk ? "text-[#1E4F8A]" : "text-[#BA1A1A]"
                }`}
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                {beforeOk ? "check_circle" : "cancel"}
              </span>
              <span className="text-sm font-semibold text-[#121C2A]">改善前照片</span>
            </div>
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold ${
                beforeOk
                  ? "bg-[#D5E3FF] text-[#124782]"
                  : "bg-[#FFDAD6] text-[#93000A]"
              }`}
            >
              {hasBeforePhoto ? "已有" : noBeforeReason.trim() ? "已填略過理由" : "缺少"}
            </span>
          </div>

          {!hasBeforePhoto && (
            <div className="pt-1 border-t border-[#C3C6D1]/60 space-y-2">
              <button
                type="button"
                onClick={() => setShowBeforeReason((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E4F8A] hover:underline"
              >
                <span>沒有改善前照片？填寫略過理由</span>
                <span className="material-symbols-outlined !text-[16px]">
                  {showBeforeReason ? "expand_less" : "expand_more"}
                </span>
              </button>
              {(showBeforeReason || noBeforeReason.trim().length > 0) && (
                <div className="bg-[#EFF4FF] border border-[#C3C6D1] rounded-lg p-2.5 space-y-1">
                  <label className="block text-xs text-[#424750]">未拍攝理由</label>
                  <input
                    type="text"
                    value={noBeforeReason}
                    onChange={(e) => setNoBeforeReason(e.target.value)}
                    placeholder="例如：緊急事件，當時無法拍攝"
                    className="w-full h-11 px-3 bg-white border border-[#C3C6D1] rounded-lg text-sm text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Item 2: 改善後照片 */}
        {afterOk ? (
          <div className="border border-[#C3C6D1] rounded-lg p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined !text-[20px] text-[#1E4F8A]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                check_circle
              </span>
              <span className="text-sm font-semibold text-[#121C2A]">改善後照片</span>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#D5E3FF] text-[#124782] text-xs font-semibold">
              已有
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setUploadPhase("after");
              fileInputRef.current?.click();
            }}
            className="w-full text-left border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 hover:bg-[#FFDAD6]/60 rounded-lg p-3 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-start gap-2.5">
              <span
                className="material-symbols-outlined !text-[20px] text-[#BA1A1A] mt-0.5"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                cancel
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#121C2A]">改善後照片</span>
                  <span className="px-2 py-0.5 rounded bg-[#FFDAD6] text-[#93000A] text-[11px] font-semibold">
                    缺少
                  </span>
                </div>
                <p className="text-xs text-[#BA1A1A] mt-0.5">點擊此處立即上傳改善後照片（無法略過）</p>
              </div>
            </div>
            <span className="material-symbols-outlined !text-[22px] text-[#BA1A1A]">add_a_photo</span>
          </button>
        )}
      </section>

      {/* 2. 補上傳照片（共用 Pop-out 模組） */}
      <section className="bg-white rounded-xl border border-[#C3C6D1] shadow-sm p-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#121C2A]">補上傳照片</h2>
          <p className="text-xs text-[#424750]">支援改善前／施作中／改善後階段與標註編輯</p>
        </div>
        <button
          type="button"
          onClick={() => setShowUploadModal(true)}
          className="h-10 px-4 rounded-xl bg-[#1E4F8A] hover:bg-[#163C6B] text-white font-semibold text-sm inline-flex items-center gap-1.5 shadow-sm transition-colors shrink-0"
        >
          <span className="material-symbols-outlined !text-[18px]">add_a_photo</span>
          <span>補上傳照片</span>
        </button>
      </section>

      <PhotoUploadModal
        open={showUploadModal}
        caseId={c.id}
        caseNo={c.case_no}
        actor={actor}
        defaultPhase="after"
        locationCode={c.primary_location_name ?? c.case_no}
        onClose={() => setShowUploadModal(false)}
        onUploaded={(ph) => {
          setMsg(`已上傳${PHASE_LABEL[ph]}照片`);
          load();
        }}
        onError={(e) => setError(e)}
      />

      {/* 3. 照片整理區（Stitch M4 大圖卡片 ＋ 3 階段 Pill） */}
      <section className="bg-white rounded-xl border border-[#C3C6D1] shadow-sm p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#121C2A]">照片整理</h2>
          <span className="font-mono-num text-xs text-[#424750]">
            共 {activeEvidences.length} 張
          </span>
        </div>

        {activeEvidences.length === 0 ? (
          <div className="text-center py-6 text-sm text-[#424750]">尚無照片</div>
        ) : (
          <div className="space-y-3">
            {activeEvidences.map((e, idx) => (
              <div key={e.id} className="border border-[#C3C6D1] rounded-xl p-3 space-y-3">
                <div className="relative w-full h-44 rounded-lg overflow-hidden border border-[#C3C6D1] bg-[#EFF4FF]">
                  <img
                    src={toEvidenceUrl(e.storage_path)}
                    alt={e.caption ?? e.phase}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#121C2A]/75 text-white font-mono-num text-xs">
                    #{idx + 1}
                  </span>
                </div>

                {/* 3 階段 Pill 切換（不再使用原生 select） */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#424750]">工程階段</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PHASES.map((p) => {
                      const active = e.phase === p.key;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => handlePhaseChange(e.id, p.key)}
                          className={`h-10 rounded-lg text-xs font-semibold border transition-colors ${
                            active
                              ? "bg-[#1E4F8A] text-white border-[#1E4F8A]"
                              : "bg-white text-[#424750] border-[#C3C6D1] hover:bg-[#EFF4FF]"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 代表照片切換 ＋ 說明 */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    aria-pressed={Boolean(e.is_representative)}
                    onClick={() => handleRepToggle(e.id, e.is_representative)}
                    className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      e.is_representative
                        ? "border-[#1E4F8A] bg-[#D5E3FF] text-[#124782]"
                        : "border-[#C3C6D1] bg-white text-[#424750] hover:bg-[#EFF4FF]"
                    }`}
                  >
                    <span
                      className="material-symbols-outlined !text-[18px]"
                      style={e.is_representative ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    >
                      star
                    </span>
                    <span>{e.is_representative ? "代表照片" : "設為代表"}</span>
                  </button>
                  <span className="text-xs text-[#424750] truncate">
                    {e.caption || "無說明"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. 選填：承攬商告知完成時間 */}
      <section className="bg-white rounded-xl border border-[#C3C6D1] shadow-sm p-4 space-y-2">
        <label className="block text-sm font-semibold text-[#121C2A]">
          承攬商告知完成時間（選填）
        </label>
        <input
          type="datetime-local"
          value={contractorReportedAt}
          onChange={(e) => setContractorReportedAt(e.target.value)}
          className="w-full h-12 px-3 bg-white border border-[#C3C6D1] rounded-lg text-sm text-[#121C2A] focus:outline-none focus:border-[#1E4F8A]"
        />
      </section>

      {/* 5. 底部固定送出列（對齊 QuickReport，避開手機底部導覽列與桌面側邊欄） */}
      <div className="fixed bottom-[72px] md:bottom-0 left-0 md:left-64 right-0 bg-white/95 backdrop-blur-md border-t border-[#C3C6D1] px-4 py-3 z-30">
        <div className="max-w-xl mx-auto space-y-1.5">
          {!complete && (
            <p className="text-xs font-medium text-[#BA1A1A] text-center">
              還缺：{missingList.join(" / ")}
            </p>
          )}
          {c.status !== "processing" && (
            <p className="text-xs text-[#424750] text-center">
              目前狀態為 {c.status}，僅「處理中」可提交驗證。
            </p>
          )}
          <button
            type="button"
            disabled={busy || !complete || c.status !== "processing"}
            onClick={doSubmit}
            className={`w-full h-12 rounded-xl font-semibold text-base text-white transition-colors ${
              busy || !complete || c.status !== "processing"
                ? "bg-slate-400 cursor-not-allowed"
                : "bg-[#1E4F8A] hover:bg-[#163C6B]"
            }`}
          >
            {busy ? "提交中..." : "提交驗證"}
          </button>
        </div>
      </div>

      {/* Fabric.js 照片標註編輯器 */}
      {annotating && uploadPreviewUrl && (
        <PhotoAnnotator
          open={true}
          imageUrl={uploadPreviewUrl}
          initialData={uploadAnnotation}
          defaultLocationCode={c.primary_location_name ?? c.case_no}
          onCancel={() => setAnnotating(false)}
          onSave={async (data) => {
            setUploadAnnotation(data);
            if (data.annotatedDataUrl) {
              setUploadPreviewUrl(data.annotatedDataUrl);
              try {
                const res = await fetch(data.annotatedDataUrl);
                const blob = await res.blob();
                const baseName = (uploadFile?.name || "annotated.jpg").replace(/\.[^.]+$/, "");
                setUploadFile(new File([blob], `${baseName}_annotated.jpg`, { type: "image/jpeg" }));
              } catch {
                /* keep original */
              }
            }
            setAnnotating(false);
          }}
        />
      )}
    </div>
  );
}
