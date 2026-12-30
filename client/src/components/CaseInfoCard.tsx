import type { ContractorItem } from "../api";
import { useI18n } from "../i18n";
import type { CaseDetail } from "../types";
import { isOverdueEligibleStatus } from "../constants/caseStatuses";
import { UserAvatar } from "./UserAvatar";

interface CaseInfoCardProps {
  caseData: CaseDetail;
  contractors: ContractorItem[];
  canEditInfo: boolean;
  isTerminal: boolean;
  dueDiffDays: number | null;
  waitingVerifyDays?: number | null;
  daysSinceReported: number | null;
  activeBlockersCount: number;
  onEditLocation: () => void;
  onEditProblem: () => void;
  onEditProcessing: () => void;
}

const SHOW_CONTRACTOR_ACCOUNT_UI = false;

export function CaseInfoCard({
  caseData: c,
  contractors,
  canEditInfo,
  isTerminal,
  dueDiffDays,
  waitingVerifyDays = null,
  daysSinceReported,
  activeBlockersCount,
  onEditLocation,
  onEditProblem,
  onEditProcessing,
}: CaseInfoCardProps) {
  const { t } = useI18n();
  const primaryLoc = c.locations?.find((l) => l.is_primary) ?? c.locations?.[0] ?? null;
  const primaryLabel =
    c.primary_location_name ||
    (primaryLoc ? [primaryLoc.drawing_code, primaryLoc.location_name].filter(Boolean).join(" ") : null);

  const matchedContractor = contractors.find(
    (o) => o.id === c.contractor_party_id || o.name === c.contractor_party_id
  );
  const contractorDisplayName = matchedContractor?.name?.trim() || c.contractor_party_id?.trim() || "—";
  const contactName = matchedContractor?.contact_name?.trim() || c.contractor_contact_id?.trim() || "—";
  const contactPhone = matchedContractor?.contact_phone?.trim() ?? "";

  return (
    <>
      {/* 1. 位置與區域、處理資訊、問題與處置說明（整合卡片） */}
      <div className="bg-surface border border-border/80 rounded-3xl p-5 sm:p-6 space-y-6 apple-shadow-card">
        {/* 位置與區域 */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-[-0.015em] text-ink flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">location_on</span>
              <span>位置與區域</span>
            </h2>
            {canEditInfo && (
              <button
                type="button"
                onClick={onEditLocation}
                className="h-8 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1 transition-colors"
              >
                <span className="material-symbols-outlined !text-[15px]">edit</span>
                <span>編輯</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="px-3 py-1 rounded-xl bg-primary-light text-primary text-sm font-semibold">
              {primaryLabel ?? "未指定主要區域"}
            </span>
            {c.location_detail && (
              <span className="text-sm text-ink-muted">詳細位置：{c.location_detail}</span>
            )}
          </div>
        </div>

        {/* 處理資訊 */}
        <div className="pt-4 border-t border-border/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-[-0.015em] text-ink flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">engineering</span>
              <span>處理資訊</span>
            </h2>
            {canEditInfo && (
              <button
                type="button"
                onClick={onEditProcessing}
                className="h-8 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1 transition-colors"
              >
                <span className="material-symbols-outlined !text-[15px]">edit</span>
                <span>編輯</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
            <div>
              <span className="text-xs text-ink-muted block">負責工程師</span>
              <div className="mt-0.5 flex items-center gap-2 min-w-0">
                {(c.responsible_engineer_name || c.responsible_engineer_id) && (
                  <UserAvatar
                    avatarConfig={c.responsible_engineer_avatar}
                    name={c.responsible_engineer_name}
                    actorId={c.responsible_engineer_id}
                    size="sm"
                  />
                )}
                <span className="font-semibold text-ink truncate">
                  {c.responsible_engineer_name || c.responsible_engineer_id || "未指派"}
                </span>
              </div>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">承攬商</span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="font-semibold text-ink">{contractorDisplayName}</span>
                {(contactPhone || c.contractor_party_id) && (
                  <a
                    href={`tel:${contactPhone || c.contractor_contact_id || "0900000000"}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl border border-primary/40 bg-primary-light/50 text-primary text-xs font-semibold hover:bg-primary-light transition-colors"
                  >
                    <span className="material-symbols-outlined !text-[13px]">call</span>
                    <span>致電</span>
                  </a>
                )}
              </div>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">承攬負責人 / 聯繫方式</span>
              <span className="font-semibold text-ink">
                {contactName}
                {contactPhone ? ` / ${contactPhone}` : ""}
              </span>
            </div>
            {SHOW_CONTRACTOR_ACCOUNT_UI && c.contractor_user_id && (
              <div>
                <span className="text-xs text-ink-muted block">{t("case.contractorAccount")}</span>
                <span className="font-semibold font-mono-num text-ink">{c.contractor_user_id}</span>
              </div>
            )}
            <div>
              <span className="text-xs text-ink-muted block">預計改善日</span>
              <span className="font-mono-num font-semibold text-ink">
                {c.due_date ? String(c.due_date).slice(0, 10) : "—"}
              </span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">提交時間</span>
              <span className="font-mono-num text-ink-muted">
                {c.submitted_at ? String(c.submitted_at).slice(0, 10) : "—"}
              </span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">內部／外部結案</span>
              <span className="font-mono-num text-ink-muted">
                {c.internally_closed_at ? String(c.internally_closed_at).slice(0, 10) : "—"} /{" "}
                {c.externally_closed_at ? String(c.externally_closed_at).slice(0, 10) : "—"}
              </span>
            </div>
          </div>
        </div>

        {/* 問題與處置說明 */}
        <div className="pt-4 border-t border-border/60 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-[-0.015em] text-ink flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">description</span>
              <span>問題與處置說明</span>
            </h2>
            {canEditInfo && (
              <button
                type="button"
                onClick={onEditProblem}
                className="h-8 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1 transition-colors"
              >
                <span className="material-symbols-outlined !text-[15px]">edit</span>
                <span>編輯</span>
              </button>
            )}
          </div>

          <div className="space-y-2 text-sm">
            <div>
              <div className="text-xs text-ink-muted mb-0.5">缺失描述</div>
              <div className="text-ink font-medium leading-relaxed max-w-prose">{c.description}</div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
              <div>
                <span className="text-xs text-ink-muted">改善方法：</span>
                <span className="text-ink">{c.improvement_method ?? "—"}</span>
              </div>
              <div>
                <span className="text-xs text-ink-muted">備註：</span>
                <span className="text-ink">{c.remark ?? "—"}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-border/60 text-sm">
            <div>
              <span className="text-xs text-ink-muted block">工種</span>
              <span className="font-semibold text-ink">{c.trade_id ?? "—"}</span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">現象</span>
              <span className="font-semibold text-ink">{c.symptom_id ?? "—"}</span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">原因</span>
              <span className="font-semibold text-ink">{c.cause_id ?? "—"}</span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">建立人</span>
              <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                {(c.entered_by_name || c.entered_by) && (
                  <UserAvatar
                    avatarConfig={c.entered_by_avatar}
                    name={c.entered_by_name}
                    actorId={c.entered_by}
                    size="xs"
                  />
                )}
                <span className="font-semibold text-ink truncate">
                  {c.entered_by_name || c.entered_by || (c.source_batch_id ? "批次匯入" : "—")}
                </span>
              </div>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">提出方</span>
              <span className="font-semibold text-ink">{c.reporter_party_id ?? "我方"}</span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">提出日</span>
              <span className="font-mono-num font-semibold text-ink">
                {c.reported_at ? String(c.reported_at).slice(0, 10) : "—"}
              </span>
            </div>
            <div>
              <span className="text-xs text-ink-muted block">優先級</span>
              <span className="font-semibold text-ink">
                {c.priority === "general" ? "一般" : c.priority === "urgent" ? "急" : c.priority === "low" ? "低" : c.priority}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2.5 M3 3 格即時指標卡 */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-surface border border-border/80 rounded-2xl p-3.5 flex flex-col justify-between apple-shadow-card">
          {c.status === "submitted" ? (
            <>
              <span className="text-xs text-ink-muted">等待內部驗證</span>
              <span className="mt-1 text-lg font-bold font-mono-num text-primary">
                {waitingVerifyDays !== null ? `等待驗證 ${waitingVerifyDays} 天` : "待驗證"}
              </span>
            </>
          ) : c.status === "internally_closed" ? (
            <>
              <span className="text-xs text-ink-muted">外部確認狀態</span>
              <span className="mt-1 text-lg font-bold text-primary truncate" title={c.handover_names?.[0] ?? "待外部確認"}>
                {c.handover_names && c.handover_names.length > 0 ? c.handover_names[0] : "待外部確認"}
              </span>
            </>
          ) : isTerminal ? (
            <>
              <span className="text-xs text-ink-muted">距預計改善日</span>
              <span className="mt-1 text-lg font-bold font-mono-num text-ink-muted">已結束</span>
            </>
          ) : !isOverdueEligibleStatus(c.status) ? (
            <>
              <span className="text-xs text-ink-muted">距預計改善日</span>
              <span className="mt-1 text-lg font-bold font-mono-num text-ink-muted">
                {dueDiffDays === null
                  ? "未排日期"
                  : dueDiffDays < 0
                    ? "待確認"
                    : dueDiffDays === 0
                      ? "今天"
                      : `剩 ${dueDiffDays} 天`}
              </span>
            </>
          ) : (
            <>
              <span className="text-xs text-ink-muted">距預計改善日</span>
              <span
                className={`mt-1 text-lg font-bold font-mono-num ${
                  dueDiffDays !== null && dueDiffDays < 0 ? "text-danger" : "text-primary"
                }`}
              >
                {dueDiffDays === null
                  ? "未排日期"
                  : dueDiffDays < 0
                    ? `逾期 ${Math.abs(dueDiffDays)} 天`
                    : dueDiffDays === 0
                      ? "今天"
                      : `剩 ${dueDiffDays} 天`}
              </span>
            </>
          )}
        </div>
        <div className="bg-surface border border-border/80 rounded-2xl p-3.5 flex flex-col justify-between apple-shadow-card">
          <span className="text-xs text-ink-muted">提出至今天數</span>
          <span className="mt-1 text-lg font-bold font-mono-num text-ink">
            {daysSinceReported !== null ? `${daysSinceReported} 天` : "—"}
          </span>
        </div>
        <div className="bg-surface border border-border/80 rounded-2xl p-3.5 flex flex-col justify-between apple-shadow-card">
          <span className="text-xs text-ink-muted">卡關中</span>
          <span
            className={`mt-1 text-lg font-bold font-mono-num ${
              activeBlockersCount > 0 ? "text-blocker" : "text-ink"
            }`}
          >
            {activeBlockersCount > 0 ? `是 (${activeBlockersCount})` : "否"}
          </span>
        </div>
      </div>
    </>
  );
}
