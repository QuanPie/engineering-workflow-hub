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
    icon: "radio_button_unchecked",
    bg: "bg-surface-muted",
    text: "text-ink-muted",
    border: "border-border",
  },
  in_progress: {
    label: "處理中",
    icon: "pending",
    bg: "bg-primary-light",
    text: "text-primary",
    border: "border-primary/30",
  },
  blocked: {
    label: "卡關中",
    icon: "warning",
    bg: "bg-warning-bg",
    text: "text-warning",
    border: "border-warning-border",
  },
  pending_verification: {
    label: "待驗證",
    icon: "fact_check",
    bg: "bg-surface-muted",
    text: "text-ink",
    border: "border-border",
  },
  returned: {
    label: "被退回",
    icon: "undo",
    bg: "bg-danger-bg",
    text: "text-danger",
    border: "border-danger-border",
  },
  closed: {
    label: "已結案",
    icon: "check_circle",
    bg: "bg-success-bg",
    text: "text-success",
    border: "border-success-border",
  },
  voided: {
    label: "已作廢",
    icon: "cancel",
    bg: "bg-surface-muted",
    text: "text-ink-muted",
    border: "border-border",
  },
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const { t } = useI18n();
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    icon: "circle",
    bg: "bg-surface-muted",
    text: "text-ink-muted",
    border: "border-border",
  };
  const i18nKey = `status.${status}`;
  const translated = t(i18nKey);
  const label = translated !== i18nKey ? translated : cfg.label;

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <span className="material-symbols-outlined text-[14px] shrink-0" aria-hidden="true">
        {cfg.icon}
      </span>
      <span>{label}</span>
    </span>
  );
}
