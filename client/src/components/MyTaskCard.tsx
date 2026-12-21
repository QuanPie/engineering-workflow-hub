import { Link, useNavigate } from "react-router-dom";
import type { Case } from "../types";
import { useI18n } from "../i18n";
import { getWaitingVerificationDays, isCaseOverdue, isOverdueEligibleStatus } from "../constants/caseStatuses";
import { EntityCard } from "./entity/EntityCard";
import { EntityIdBadge } from "./entity/EntityIdBadge";

const STATUS_META: Record<string, { label: string; icon: string; badgeClass: string }> = {
  new: { label: "新建立", icon: "fiber_new", badgeClass: "bg-[#D5E3FF] text-[#124782]" },
  processing: { label: "處理中", icon: "pending", badgeClass: "bg-[#FFDCBD] text-[#693C00]" },
  submitted: { label: "待內部驗證", icon: "fact_check", badgeClass: "bg-[#E6EEFF] text-[#1E4F8A]" },
  internally_closed: { label: "內部結案", icon: "check_circle", badgeClass: "bg-[#D7F5DF] text-[#146C2E]" },
  externally_closed: { label: "外部結案", icon: "verified", badgeClass: "bg-[#D7F5DF] text-[#146C2E]" },
  merged: { label: "已合併", icon: "merge", badgeClass: "bg-[#E6EEFF] text-[#424750]" },
};

interface MyTaskCardProps {
  c: Case;
  today: string;
  todayMs: number;
  isReturned: boolean;
  onOpenBlocker: (c: Case) => void;
  onOpenUpload: (c: Case) => void;
}

export function MyTaskCard({ c, today, todayMs, isReturned, onOpenBlocker, onOpenUpload }: MyTaskCardProps) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const dueStr = c.due_date ? String(c.due_date).slice(0, 10) : null;
  const dueMs = dueStr ? new Date(`${dueStr}T00:00:00Z`).getTime() : null;
  const isOverdue = isCaseOverdue(c, today);
  const waitingVerifyDays = getWaitingVerificationDays(c, today);
  const isToday = Boolean(dueStr && dueStr === today);
  const overdueDays = dueMs !== null && isOverdue ? Math.floor((todayMs - dueMs) / 86400000) : 0;
  const remainDays = dueMs !== null && !isOverdue ? Math.max(0, Math.floor((dueMs - todayMs) / 86400000)) : 0;
  const blocked = (c.active_blocker_count ?? 0) > 0;
  const missingAfter = c.status === "processing" && (c.after_photo_count ?? 0) === 0;
  const locationText = [c.primary_location_name?.trim(), c.location_detail?.replace(/^區域:\s*/, "").trim()].filter(Boolean).join(" / ");
  const statusMeta = STATUS_META[c.status] ?? { label: c.status, icon: "info", badgeClass: "bg-[#E6EEFF] text-[#424750]" };

  return (
    <EntityCard
      tone={blocked ? "blocked" : "default"}
      className="shadow-sm hover:border-[#1E4F8A]/50"
      idSlot={
        <Link to={`/cases/${c.id}`} className="text-sm font-medium hover:text-primary hover:underline">
          <EntityIdBadge>#{c.case_no}</EntityIdBadge>
        </Link>
      }
      badgeSlot={
        <>
          {isReturned && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-semibold">
              <span className="material-symbols-outlined text-[14px]">undo</span>
              <span>被退回</span>
            </span>
          )}
          {isOverdue && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFDAD6] text-[#BA1A1A] text-xs font-semibold">
              <span className="material-symbols-outlined text-[14px]">schedule</span>
              <span>已逾期</span>
            </span>
          )}
          {c.is_emergency ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFDAD6] text-[#BA1A1A] text-xs font-medium">
              <span className="material-symbols-outlined text-[15px]" style={{ fontVariationSettings: "'FILL' 1" }}>flag</span>
              <span>{t("tasks.emergency")}</span>
            </span>
          ) : null}
          {blocked && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFDBD1] text-[#B12D00] text-xs font-medium">
              <span className="material-symbols-outlined text-[15px]">block</span>
              <span>{t("tasks.blocked")}</span>
            </span>
          )}
        </>
      }
      statusSlot={
        <span className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${statusMeta.badgeClass}`}>
          <span className="material-symbols-outlined text-[15px]">{statusMeta.icon}</span>
          <span>{t(`status.${c.status}`) !== `status.${c.status}` ? t(`status.${c.status}`) : statusMeta.label}</span>
        </span>
      }
      titleSlot={
        <Link to={`/cases/${c.id}`} className="flex flex-col gap-1 group">
          <h2 className="text-[16px] leading-[24px] font-semibold text-[#121C2A] group-hover:text-[#1E4F8A] transition-colors">
            {t("tasks.location")}：{locationText}
          </h2>
          <p className="text-[15px] leading-[22px] text-[#424750] line-clamp-2">{c.description}</p>
          {(c.improvement_method || c.remark) && (
            <p className="text-xs text-[#737781] line-clamp-1">{c.improvement_method ?? c.remark}</p>
          )}
        </Link>
      }
      metaSlot={
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono-num text-[#737781]">{dueStr ?? t("tasks.noDueDate")}</span>
            {waitingVerifyDays !== null ? (
              <span className="font-medium text-[#1E4F8A]">等待驗證 {waitingVerifyDays} 天</span>
            ) : dueStr && isOverdueEligibleStatus(c.status) ? (
              <span className={isOverdue ? "font-semibold text-[#BA1A1A]" : "font-medium text-[#424750]"}>
                {isOverdue ? `${t("tasks.overduePrefix")} ${overdueDays} ${t("tasks.daysUnit")}` : isToday ? t("tasks.today") : `${t("tasks.remainPrefix")} ${remainDays} ${t("tasks.daysUnit")}`}
              </span>
            ) : null}
            {c.contractor_party_id && <span className="text-[#424750]">· {c.contractor_party_id}</span>}
          </div>
          {missingAfter && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#693C00] shrink-0">
              <span className="material-symbols-outlined text-[15px]">no_photography</span>
              <span>{t("tasks.missingAfterPhoto")}</span>
            </span>
          )}
        </div>
      }
      actionSlot={
        c.status === "processing" ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onOpenBlocker(c)} className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#FE5E2F]/40 bg-[#FFDBD1]/50 text-[#872000] text-xs font-semibold hover:bg-[#FFDBD1] transition-colors">
              <span className="material-symbols-outlined text-[16px]">block</span>
              <span>{t("tasks.action.blocker")}</span>
            </button>
            <button type="button" onClick={() => onOpenUpload(c)} className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E4F8A]/30 bg-[#EFF4FF] text-[#1E4F8A] text-xs font-semibold hover:bg-[#D5E3FF] transition-colors">
              <span className="material-symbols-outlined text-[16px]">add_a_photo</span>
              <span>{t("tasks.action.upload")}</span>
            </button>
            <button type="button" onClick={() => navigate(`/cases/${c.id}/submit`)} className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E4F8A] hover:bg-[#00386D] text-white text-xs font-semibold transition-colors">
              <span className="material-symbols-outlined text-[16px]">check_circle</span>
              <span>{t("tasks.action.submit")}</span>
            </button>
          </div>
        ) : null
      }
    />
  );
}
