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
    bg: "bg-slate-100 dark:bg-[#23242B]",
    text: "text-slate-700 dark:text-[#C5C7D0]",
    border: "border-slate-300 dark:border-[#3A3C47]",
  },
  in_progress: {
    label: "處理中",
    icon: "◐",
    bg: "bg-blue-50 dark:bg-[#1C2634]",
    text: "text-[#1E4F8A] dark:text-[#93B4D8]",
    border: "border-blue-200 dark:border-[#2E3F56]",
  },
  blocked: {
    label: "卡關中",
    icon: "▲",
    bg: "bg-amber-50 dark:bg-[#2B2217]",
    text: "text-amber-800 dark:text-[#D8B47C]",
    border: "border-amber-300 dark:border-[#473824]",
  },
  pending_verification: {
    label: "待驗證",
    icon: "◎",
    bg: "bg-indigo-50 dark:bg-[#232233]",
    text: "text-indigo-800 dark:text-[#A9AEDB]",
    border: "border-indigo-200 dark:border-[#393754]",
  },
  returned: {
    label: "被退回",
    icon: "↩",
    bg: "bg-red-50 dark:bg-[#2C1C1E]",
    text: "text-[#BA1A1A] dark:text-[#DB9292]",
    border: "border-red-200 dark:border-[#4A2E32]",
  },
  closed: {
    label: "已結案",
    icon: "✓",
    bg: "bg-emerald-50 dark:bg-[#172720]",
    text: "text-emerald-800 dark:text-[#86C3A1]",
    border: "border-emerald-200 dark:border-[#284436]",
  },
  voided: {
    label: "已作廢",
    icon: "✕",
    bg: "bg-neutral-100 dark:bg-[#222227]",
    text: "text-neutral-600 dark:text-[#A1A1AA]",
    border: "border-neutral-300 dark:border-[#36363E]",
  },
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const { t } = useI18n();
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    icon: "•",
    bg: "bg-slate-100 dark:bg-[#23242B]",
    text: "text-slate-700 dark:text-[#C5C7D0]",
    border: "border-slate-300 dark:border-[#3A3C47]",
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
