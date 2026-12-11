import React from "react";
import { useI18n } from "../i18n";

export type CaseStatus =
  | "pending_dispatch"
  | "in_progress"
  | "blocked"
  | "pending_verification"
  | "returned"
  | "closed"
  | "voided"
  | string;

const STATUS_MAP: Record<
  string,
  { label: string; icon: string; bg: string; text: string; border: string }
> = {
  pending_dispatch: {
    label: "待派工",
    icon: "○",
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-300",
  },
  in_progress: {
    label: "處理中",
    icon: "◐",
    bg: "bg-blue-50",
    text: "text-[#1E4F8A]",
    border: "border-blue-200",
  },
  blocked: {
    label: "卡關中",
    icon: "▲",
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-300",
  },
  pending_verification: {
    label: "待驗證",
    icon: "◎",
    bg: "bg-indigo-50",
    text: "text-indigo-800",
    border: "border-indigo-200",
  },
  returned: {
    label: "被退回",
    icon: "↩",
    bg: "bg-red-50",
    text: "text-[#BA1A1A]",
    border: "border-red-200",
  },
  closed: {
    label: "已結案",
    icon: "✓",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
  },
  voided: {
    label: "已作廢",
    icon: "✕",
    bg: "bg-neutral-100",
    text: "text-neutral-500",
    border: "border-neutral-300",
  },
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const { t } = useI18n();
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    icon: "•",
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-300",
  };
  const i18nKey = `status.${status}`;
  const translated = t(i18nKey);
  const label = translated !== i18nKey ? translated : cfg.label;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <span aria-hidden="true">{cfg.icon}</span>
      <span>{label}</span>
    </span>
  );
}
