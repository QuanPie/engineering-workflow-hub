import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getActor, getCase, getRole, submitCase, updateEvidenceLink } from "../api";
import { EvidenceImage } from "../components/EvidenceImage";
import { PhotoUploadModal } from "../components/PhotoUploadModal";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { useElapsedTimer } from "../hooks/useElapsedTimer";
import { getToastStackContainer } from "../lib/toastStack";
import type { CaseDetail } from "../types";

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
  const [c, setC] = useState<CaseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [noBeforeReason, setNoBeforeReason] = useState("");
  const [showBeforeReason, setShowBeforeReason] = useState(false);
  const [contractorReportedAt, setContractorReportedAt] = useState("");
  const [uploadPhase, setUploadPhase] = useState<"before" | "during" | "after">("after");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitElapsed = useElapsedTimer(busy);

  useDirtyExitGuard(
    Boolean(
      c &&
        (noBeforeReason.trim() !== (c.no_before_photo_reason ?? "").trim() ||
          contractorReportedAt !== (c.contractor_reported_at ?? "")),
    ) && !busy,
  );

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
      <div className="max-w-xl lg:max-w-3xl mx-auto p-6 text-danger bg-danger-bg border border-danger-border rounded-3xl text-sm">
        載入失敗：{error}
      </div>
    );
  }
  if (!c) {
    return (
      <div className="max-w-xl lg:max-w-3xl mx-auto p-6 text-ink-muted text-sm">
        載入中...
      </div>
    );
  }

  const activeEvidences = (c.evidences ?? []).filter((e) => !e.voided);
  const hasBeforePhoto = activeEvidences.some((e) => e.phase === "before");
  const beforeOk = hasBeforePhoto || noBeforeReason.trim().length > 0;
  const afterOk = activeEvidences.some((e) => e.phase === "after");
  const complete = beforeOk && afterOk;
  const readyCount = (beforeOk ? 1 : 0) + (afterOk ? 1 : 0);

  const missingList: string[] = [];
  if (!beforeOk) missingList.push("改善前照片（或填寫略過理由）");
  if (!afterOk) missingList.push("改善後照片");

  const handlePhaseChange = async (evidenceId: string, phase: "before" | "during" | "after") => {
    setError(null);
    try {
      await updateEvidenceLink(evidenceId, {
        case_id: c.id,
        phase,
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
      });
      navigate(`/cases/${c.id}`);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const isUnauthorizedEngineer = getRole() === "engineer" && c.responsible_engineer_id !== getActor();
  const canEdit = !isUnauthorizedEngineer && c.status === "processing";

  return (
    <div className="max-w-xl lg:max-w-3xl mx-auto space-y-6 pb-8">
      {isUnauthorizedEngineer && (
        <div className="bg-warning-bg border border-warning-border text-warning rounded-2xl px-4 py-3 text-sm font-medium flex items-start gap-2.5">
          <span className="material-symbols-outlined !text-[18px] shrink-0 mt-0.5">info</span>
          <span>僅負責此案件的工程師可補件、調整照片與提交驗證（目前為唯讀檢視）。</span>
        </div>
      )}

      {/* 浮動操作提示 */}
      {(msg || error) &&
        (() => {
          const items = (
            <>
              {msg && (
                <div
                  role="status"
                  className="pointer-events-auto apple-material apple-hairline apple-shadow-float rounded-3xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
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
                  className="pointer-events-auto apple-material apple-hairline apple-shadow-float rounded-3xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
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
            </>
          );
          const stack = getToastStackContainer("top-right");
          return stack ? createPortal(items, stack) : items;
        })()}

      {/* 頂部導覽列 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to={`/cases/${c.id}`}
            className="min-h-[44px] px-3 -ml-2 rounded-2xl inline-flex items-center gap-1 text-primary hover:bg-primary-light/70 transition-colors apple-ease text-sm font-medium shrink-0"
          >
            <span className="material-symbols-outlined !text-[18px]">arrow_back_ios_new</span>
            <span>返回</span>
          </Link>
          <div className="min-w-0">
            <div className="text-xs font-medium text-ink-muted">補件與內部驗證</div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.022em] text-ink truncate font-mono-num">
              案件 #{c.case_no}
            </h1>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-semibold font-mono-num shrink-0 ${
            complete
              ? "bg-success-bg text-success border-success-border"
              : "bg-surface-muted text-ink-muted border-border"
          }`}
        >
          <span
            className="material-symbols-outlined !text-[15px]"
            style={complete ? { fontVariationSettings: "'FILL' 1" } : undefined}
          >
            {complete ? "check_circle" : "pending"}
          </span>
          <span>{readyCount}/2 已備齊</span>
        </span>
      </div>

      {/* 1. 提交前檢核（Apple Grouped Inset List） */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card overflow-hidden">
        <div className="px-5 sm:px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-[-0.015em] text-ink">提交前檢核</h2>
            <p className="text-xs text-ink-muted mt-0.5">送交工程主管驗證前，需備齊改善前後照片</p>
          </div>
          <span className="font-mono-num text-xs font-semibold text-ink-muted shrink-0">
            {readyCount}/2
          </span>
        </div>

        <div className="divide-y divide-border/60 border-t border-border/60">
          {/* Item 1: 改善前照片 */}
          <div className="px-5 sm:px-6 py-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`material-symbols-outlined !text-[20px] shrink-0 ${
                    beforeOk ? "text-success" : "text-danger"
                  }`}
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  {beforeOk ? "check_circle" : "cancel"}
                </span>
                <span className="text-sm font-semibold text-ink">改善前照片</span>
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-xl border text-xs font-semibold shrink-0 ${
                  beforeOk
                    ? "bg-success-bg text-success border-success-border"
                    : "bg-danger-bg text-danger border-danger-border"
                }`}
              >
                {hasBeforePhoto ? "已有" : noBeforeReason.trim() ? "已填略過理由" : "缺少"}
              </span>
            </div>

            {!hasBeforePhoto && (
              <div className="space-y-2.5 pl-7">
                <button
                  type="button"
                  onClick={() => setShowBeforeReason((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <span>沒有改善前照片？填寫略過理由</span>
                  <span className="material-symbols-outlined !text-[16px]">
                    {showBeforeReason || noBeforeReason.trim().length > 0
                      ? "expand_less"
                      : "expand_more"}
                  </span>
                </button>
                {(showBeforeReason || noBeforeReason.trim().length > 0) && (
                  <div className="bg-surface-muted/70 rounded-2xl p-3.5 space-y-1.5">
                    <label className="block text-xs font-medium text-ink-muted">未拍攝理由</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={noBeforeReason}
                      onChange={(e) => setNoBeforeReason(e.target.value)}
                      placeholder="例如：緊急事件，當時無法拍攝"
                      className="w-full h-11 px-3.5 bg-surface border border-border rounded-xl text-base md:text-sm text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Item 2: 改善後照片 */}
          {afterOk ? (
            <div className="px-5 sm:px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="material-symbols-outlined !text-[20px] text-success shrink-0"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  check_circle
                </span>
                <span className="text-sm font-semibold text-ink">改善後照片</span>
              </div>
              <span className="inline-flex items-center px-2.5 py-1 rounded-xl border bg-success-bg text-success border-success-border text-xs font-semibold shrink-0">
                已有
              </span>
            </div>
          ) : (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                setUploadPhase("after");
                setShowUploadModal(true);
              }}
              className="w-full text-left px-5 sm:px-6 py-4 hover:bg-danger-bg/35 transition-colors flex items-center justify-between gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className="material-symbols-outlined !text-[20px] text-danger mt-0.5 shrink-0"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  cancel
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-ink">改善後照片</span>
                    <span className="px-2 py-0.5 rounded-xl border bg-danger-bg text-danger border-danger-border text-[11px] font-semibold">
                      缺少
                    </span>
                  </div>
                  <p className="text-xs text-danger mt-0.5">點擊立即上傳改善後照片（無法略過）</p>
                </div>
              </div>
              <span className="bg-danger-bg text-danger border border-danger-border rounded-2xl px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
                <span className="material-symbols-outlined !text-[16px]">add_a_photo</span>
                <span>上傳</span>
              </span>
            </button>
          )}
        </div>
      </section>

      <PhotoUploadModal
        open={showUploadModal}
        caseId={c.id}
        caseNo={c.case_no}
        defaultPhase={uploadPhase}
        locationCode={c.primary_location_name ?? c.case_no}
        onClose={() => setShowUploadModal(false)}
        onUploaded={(ph) => {
          setMsg(`已上傳${PHASE_LABEL[ph]}照片`);
          load();
        }}
        onError={(e) => setError(e)}
      />

      {/* 2. 照片整理與補上傳 */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold tracking-[-0.015em] text-ink">照片整理</h2>
              <span className="font-mono-num text-xs font-medium text-ink-muted bg-surface-muted px-2 py-0.5 rounded-xl">
                共 {activeEvidences.length} 張
              </span>
            </div>
            <p className="text-xs text-ink-muted mt-0.5">切換工程階段或標記代表照片</p>
          </div>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setShowUploadModal(true)}
            className="h-10 px-4 rounded-2xl bg-primary-light text-primary hover:bg-primary/15 font-semibold text-sm inline-flex items-center gap-1.5 transition-[background-color,transform] active:scale-[0.98] apple-ease shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined !text-[18px]">add_a_photo</span>
            <span>補上傳照片</span>
          </button>
        </div>

        {activeEvidences.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface-muted/40 py-10 px-4 text-center space-y-2">
            <span className="material-symbols-outlined !text-[32px] text-ink-muted">
              photo_library
            </span>
            <div className="text-sm font-medium text-ink">尚無改善照片</div>
            <p className="text-xs text-ink-muted">點擊右上角「補上傳照片」新增改善前／施作中／改善後照片</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {activeEvidences.map((e, idx) => (
              <article
                key={e.id}
                className="rounded-2xl border border-border/80 bg-surface overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[4/3] w-full bg-surface-muted overflow-hidden">
                  <EvidenceImage
                    evidenceId={e.id}
                    alt={e.caption ?? e.phase}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-xl bg-black/65 backdrop-blur-sm text-white font-mono-num text-xs font-medium">
                    #{idx + 1}
                  </span>
                </div>

                <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
                  {/* Apple Segmented Control: 改善前 / 施作中 / 改善後 */}
                  <div
                    role="group"
                    aria-label="工程階段"
                    className="grid grid-cols-3 bg-surface-muted p-1 rounded-2xl gap-1"
                  >
                    {PHASES.map((p) => {
                      const active = e.phase === p.key;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          disabled={!canEdit}
                          aria-pressed={active}
                          onClick={() => handlePhaseChange(e.id, p.key)}
                          className={`min-h-[34px] px-2 rounded-xl text-xs transition-[background-color,color,transform] apple-ease disabled:opacity-50 disabled:cursor-not-allowed ${
                            active
                              ? "bg-surface text-ink font-semibold apple-shadow-card"
                              : "text-ink-muted hover:text-ink font-medium"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* 代表照片切換 ＋ 說明 */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={!canEdit}
                      aria-pressed={Boolean(e.is_representative)}
                      onClick={() => handleRepToggle(e.id, e.is_representative)}
                      className={`inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                        e.is_representative
                          ? "border-primary/40 bg-primary-light text-primary"
                          : "border-border bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
                      }`}
                    >
                      <span
                        className="material-symbols-outlined !text-[16px]"
                        style={e.is_representative ? { fontVariationSettings: "'FILL' 1" } : undefined}
                      >
                        star
                      </span>
                      <span>{e.is_representative ? "代表照片" : "設為代表"}</span>
                    </button>
                    <span className="text-xs text-ink-muted truncate" title={e.caption || "無說明"}>
                      {e.caption || "無說明"}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 3. 選填：承攬商告知完成時間 */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-5 sm:p-6 space-y-3">
        <div>
          <label htmlFor="contractor-reported-at" className="block text-base font-semibold tracking-[-0.015em] text-ink">
            承攬商告知完成時間（選填）
          </label>
          <p className="text-xs text-ink-muted mt-0.5">記錄現場回報完工的實際時間</p>
        </div>
        <input
          id="contractor-reported-at"
          type="datetime-local"
          disabled={!canEdit}
          value={contractorReportedAt}
          onChange={(e) => setContractorReportedAt(e.target.value)}
          className="w-full h-11 px-3.5 bg-surface border border-border rounded-xl text-base md:text-sm text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
        />
      </section>

      {/* 4. 懸浮式送出列（Sticky Apple Material） */}
      <div className="sticky bottom-20 md:bottom-6 z-30 rounded-3xl apple-material apple-hairline apple-shadow-float p-3.5 sm:p-4 motion-reduce:transition-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            {c.status !== "processing" ? (
              <p className="text-xs text-ink-muted flex items-center gap-1.5">
                <span className="material-symbols-outlined !text-[16px] shrink-0">info</span>
                <span>目前狀態為 {c.status}，僅「處理中」可提交驗證。</span>
              </p>
            ) : !complete ? (
              <p className="text-xs font-medium text-danger flex items-center gap-1.5">
                <span className="material-symbols-outlined !text-[16px] shrink-0">error</span>
                <span className="truncate">還缺：{missingList.join("、")}</span>
              </p>
            ) : (
              <p className="text-xs font-medium text-success flex items-center gap-1.5">
                <span
                  className="material-symbols-outlined !text-[16px] shrink-0"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  check_circle
                </span>
                <span>檢核項目已備齊，可送出內部驗證</span>
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={busy || !complete || !canEdit}
            onClick={doSubmit}
            className={`w-full sm:w-auto sm:min-w-[168px] h-12 px-6 rounded-2xl font-semibold text-sm sm:text-base transition-[background-color,transform] active:scale-[0.98] apple-ease shrink-0 ${
              busy || !complete || !canEdit
                ? "bg-surface-muted text-ink-muted border border-border cursor-not-allowed"
                : "bg-primary hover:bg-primary-hover text-white"
            }`}
          >
            {busy
              ? submitElapsed > 0
                ? `提交中（已耗時 ${submitElapsed} 秒）...`
                : "提交中..."
              : "提交驗證"}
          </button>
        </div>
      </div>
    </div>
  );
}
