import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getActor, getCase, getRole, submitCase, updateEvidenceLink, uploadEvidence } from "../api";
import { EvidenceImage } from "../components/EvidenceImage";
import { getToastStackContainer } from "../lib/toastStack";
import type { CaseDetail } from "../types";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PhotoUploadModal } from "../components/PhotoUploadModal";
import { EntityCard } from "../components/entity/EntityCard";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { useElapsedTimer } from "../hooks/useElapsedTimer";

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
      <div className="p-6 text-danger bg-danger-bg rounded-2xl text-sm">
        載入失敗：{error}
      </div>
    );
  }
  if (!c) return <div className="p-6 text-ink-muted text-sm">載入中...</div>;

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
    <div className="pb-56 md:pb-44 max-w-xl lg:max-w-3xl mx-auto space-y-5">
      {isUnauthorizedEngineer && (
        <div className="bg-warning-bg border border-warning/40 text-warning rounded-2xl px-4 py-3 text-sm font-medium">
          僅負責此案件的工程師可補件、調整照片與提交驗證（目前為唯讀檢視）。
        </div>
      )}
      {/* 浮動操作提示 Dialog（無邊框半透明模糊，30 秒自動清除） */}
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

      {/* Stitch M4 Top Bar */}
      <div className="flex items-center gap-3">
        <Link
          to={`/cases/${c.id}`}
          className="min-h-[44px] px-2 inline-flex items-center gap-1 text-primary font-medium text-sm shrink-0"
        >
          <span className="material-symbols-outlined !text-[18px]">arrow_back</span>
          <span>返回</span>
        </Link>
        <h1 className="text-lg sm:text-xl font-bold tracking-[-0.022em] text-ink truncate font-mono-num">
          提交 #{c.case_no} 給工程主管驗證
        </h1>
      </div>

      {/* 1. 提交前檢核（Stitch M4 Required Checklist Card） */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">提交前檢核</h2>
          <span className="font-mono-num text-xs font-semibold text-ink-muted">
            {readyCount}/2 已備齊
          </span>
        </div>

        {/* Item 1: 改善前照片 */}
        <div className="border border-border rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`material-symbols-outlined !text-[20px] ${
                  beforeOk ? "text-primary" : "text-danger"
                }`}
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                {beforeOk ? "check_circle" : "cancel"}
              </span>
              <span className="text-sm font-semibold text-ink">改善前照片</span>
            </div>
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-semibold ${
                beforeOk
                  ? "bg-primary-light text-primary"
                  : "bg-danger-bg text-danger"
              }`}
            >
              {hasBeforePhoto ? "已有" : noBeforeReason.trim() ? "已填略過理由" : "缺少"}
            </span>
          </div>

          {!hasBeforePhoto && (
            <div className="pt-1 border-t border-border/60 space-y-2">
              <button
                type="button"
                onClick={() => setShowBeforeReason((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>沒有改善前照片？填寫略過理由</span>
                <span className="material-symbols-outlined !text-[16px]">
                  {showBeforeReason ? "expand_less" : "expand_more"}
                </span>
              </button>
              {(showBeforeReason || noBeforeReason.trim().length > 0) && (
                <div className="bg-surface-muted border border-border rounded-2xl p-2.5 space-y-1">
                  <label className="block text-xs text-ink-muted">未拍攝理由</label>
                  <input
                    type="text"
                    value={noBeforeReason}
                    onChange={(e) => setNoBeforeReason(e.target.value)}
                    placeholder="例如：緊急事件，當時無法拍攝"
                    className="w-full h-11 px-3 bg-surface border border-border rounded-xl text-base md:text-sm text-ink focus:outline-none focus:border-primary"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Item 2: 改善後照片 */}
        {afterOk ? (
          <div className="border border-border rounded-2xl p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined !text-[20px] text-primary"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                check_circle
              </span>
              <span className="text-sm font-semibold text-ink">改善後照片</span>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-xl bg-primary-light text-primary text-xs font-semibold">
              已有
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setUploadPhase("after");
              setShowUploadModal(true);
            }}
            className="w-full text-left border border-danger/40 bg-danger-bg/50 hover:bg-danger-bg/70 rounded-2xl p-3 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-start gap-2.5">
              <span
                className="material-symbols-outlined !text-[20px] text-danger mt-0.5"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                cancel
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-ink">改善後照片</span>
                  <span className="px-2 py-0.5 rounded-xl bg-danger-bg text-danger text-[11px] font-semibold">
                    缺少
                  </span>
                </div>
                <p className="text-xs text-danger mt-0.5">點擊此處立即上傳改善後照片（無法略過）</p>
              </div>
            </div>
            <span className="material-symbols-outlined !text-[22px] text-danger">add_a_photo</span>
          </button>
        )}
      </section>

      {/* 2. 補上傳照片（共用 Pop-out 模組） */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">補上傳照片</h2>
          <p className="text-xs text-ink-muted">支援改善前／施作中／改善後階段與標註編輯</p>
        </div>
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => setShowUploadModal(true)}
          className="h-10 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white font-semibold text-sm inline-flex items-center gap-1.5 transition-[background-color,transform] active:scale-[0.98] apple-ease shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <span className="material-symbols-outlined !text-[18px]">add_a_photo</span>
          <span>補上傳照片</span>
        </button>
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

      {/* 3. 照片整理區（Stitch M4 大圖卡片 ＋ 3 階段 Pill） */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">照片整理</h2>
          <span className="font-mono-num text-xs text-ink-muted">
            共 {activeEvidences.length} 張
          </span>
        </div>

        {activeEvidences.length === 0 ? (
          <div className="text-center py-6 text-sm text-ink-muted">尚無照片</div>
        ) : (
          <div className="space-y-3">
            {activeEvidences.map((e, idx) => (
              <EntityCard
                key={e.id}
                gap="relaxed"
                padding="compact"
                mediaSlot={
                  <div className="relative w-full h-44 rounded-xl overflow-hidden border border-border bg-surface-muted">
                    <EvidenceImage
                      evidenceId={e.id}
                      alt={e.caption ?? e.phase}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-xl bg-black/75 text-white font-mono-num text-xs">
                      #{idx + 1}
                    </span>
                  </div>
                }
                titleSlot={
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-ink-muted">工程階段</span>
                    <select
                      aria-label="工程階段"
                      disabled={!canEdit}
                      value={e.phase}
                      onChange={(ev) => handlePhaseChange(e.id, ev.target.value as (typeof PHASES)[number]["key"])}
                      className="w-full h-10 px-3 rounded-xl border border-border bg-surface text-base md:text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {PHASES.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                }
                actionSlot={
                  /* 代表照片切換 ＋ 說明 */
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!canEdit}
                      aria-pressed={Boolean(e.is_representative)}
                      onClick={() => handleRepToggle(e.id, e.is_representative)}
                      className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-2xl border text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                        e.is_representative
                          ? "border-primary bg-primary-light text-primary"
                          : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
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
                    <span className="text-xs text-ink-muted truncate">
                      {e.caption || "無說明"}
                    </span>
                  </div>
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. 選填：承攬商告知完成時間 */}
      <section className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-2">
        <label className="block text-sm font-semibold text-ink">
          承攬商告知完成時間（選填）
        </label>
        <input
          type="datetime-local"
          value={contractorReportedAt}
          onChange={(e) => setContractorReportedAt(e.target.value)}
          className="w-full h-12 px-3 bg-surface border border-border rounded-xl text-base md:text-sm text-ink focus:outline-none focus:border-primary"
        />
      </section>

      {/* 5. 底部固定送出列（對齊 QuickReport，避開手機底部導覽列與桌面側邊欄） */}
      <div className="fixed bottom-[72px] md:bottom-0 left-0 md:left-64 right-0 apple-material border-t border-border/70 px-4 py-3 z-30">
        <div className="max-w-xl lg:max-w-3xl mx-auto space-y-1.5">
          {!complete && (
            <p className="text-xs font-medium text-danger text-center">
              還缺：{missingList.join(" / ")}
            </p>
          )}
          {c.status !== "processing" && (
            <p className="text-xs text-ink-muted text-center">
              目前狀態為 {c.status}，僅「處理中」可提交驗證。
            </p>
          )}
          <button
            type="button"
            disabled={busy || !complete || !canEdit}
            onClick={doSubmit}
            className={`w-full h-12 rounded-2xl font-semibold text-base text-white transition-[background-color,transform] active:scale-[0.98] apple-ease ${
              busy || !complete || !canEdit
                ? "bg-surface-muted text-ink-muted border border-border cursor-not-allowed"
                : "bg-primary hover:bg-primary-hover"
            }`}
          >
            {busy ? (submitElapsed > 0 ? `提交中（已耗時 ${submitElapsed} 秒）...` : "提交中...") : "提交驗證"}
          </button>
        </div>
      </div>
    </div>
  );
}
