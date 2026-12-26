import React from "react";
import type { AuditLogItem } from "../types";
import { EVIDENCE_PHASE_LABEL } from "../constants/caseStatuses";

export type { AuditLogItem };

const STATUS_LABEL: Record<string, string> = {
  new: "新建立",
  processing: "處理中",
  submitted: "待驗證",
  internally_closed: "內部結案",
  externally_closed: "已點交結案",
  returned: "已退回",
  voided: "已作廢",
  merged: "已合併",
};

function formatActionLabel(log: AuditLogItem): string {
  switch (log.action) {
    case "imported":
      return "從系統匯入建案";
    case "created":
      return "建立案件";
    case "status":
    case "status_change":
      return `狀態變更：${STATUS_LABEL[log.old_value ?? ""] ?? log.old_value ?? "—"} → ${STATUS_LABEL[log.new_value ?? ""] ?? log.new_value ?? "—"}`;
    case "manager_approve_tracking":
      return `工程主管確認簽核進入追蹤（指派：${log.new_value ?? "—"}）`;
    case "manager_reject_return":
      return `主管退回補件${log.new_value ? `（${log.new_value}）` : ""}`;
    case "manager_void_case":
      return `主管作廢案件${log.new_value ? `（${log.new_value}）` : ""}`;
    case "assign":
      return `變更派工設定（${log.new_value ?? "—"}）`;
    case "blocker_start":
      return `登記卡關：${log.new_value ?? ""}`;
    case "blocker_end":
      return `解除卡關：${log.old_value ?? ""}`;
    case "internal_close":
      return `內部結案（原因：${log.new_value ?? "—"}）`;
    case "return":
      return `退回重辦${log.new_value ? `（${log.new_value}）` : ""}`;
    case "handover_pass":
      return "點交驗證通過";
    case "handover_fail":
      return `點交驗證未通過${log.new_value ? `（${log.new_value}）` : ""}`;
    case "visibility_change":
      return `可見範圍變更：${log.old_value ?? "—"} → ${log.new_value ?? "—"}`;
    case "location_attach":
      return `更新位置資訊（${log.new_value ?? "—"}）`;
    case "evidence_phase_change":
      return `變更照片階段：${log.old_value ? (EVIDENCE_PHASE_LABEL[log.old_value] ?? log.old_value) : "—"} → ${log.new_value ? (EVIDENCE_PHASE_LABEL[log.new_value] ?? log.new_value) : "—"}`;
    case "evidence_unlink":
      return "移除照片關聯";
    case "evidence_void":
      return "作廢照片證據";
    case "engineer_change":
      return `變更負責工程師：${log.old_value ?? "—"} → ${log.new_value ?? "—"}`;
    case "contractor_change":
      return `變更承攬廠商：${log.old_value ?? "—"} → ${log.new_value ?? "—"}`;
    default:
      return log.action;
  }
}

const KEY_EVENT_ACTIONS = new Set([
  "imported",
  "created",
  "status",
  "status_change",
  "manager_approve_tracking",
  "manager_reject_return",
  "manager_void_case",
  "blocker_start",
  "blocker_end",
  "internal_close",
  "return",
  "handover_pass",
  "handover_fail",
]);

interface CaseAuditLogProps {
  logs: AuditLogItem[];
  title?: string;
  keyEventsOnly?: boolean;
}

export function CaseAuditLog({
  logs,
  title = "關鍵事件處理節點",
  keyEventsOnly = false,
}: CaseAuditLogProps) {
  const filtered = keyEventsOnly
    ? logs.filter((l) => KEY_EVENT_ACTIONS.has(l.action))
    : logs;
  const sorted = [...filtered].sort(
    (a, b) =>
      new Date(b.created_at ?? b.occurred_at).getTime() -
      new Date(a.created_at ?? a.occurred_at).getTime()
  );

  return (
    <div className="space-y-2.5 pt-3 border-t border-border/60">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-ink-muted">
          {title}（{sorted.length}）
        </span>
      </div>
      {sorted.length === 0 ? (
        <div className="text-xs text-ink-muted py-3 text-center bg-canvas rounded-lg">
          尚無事件紀錄
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map((log) => {
            const isBlocker =
              log.action === "blocker_start" || log.action === "blocker_end";
            return (
              <div
                key={log.id}
                className={`flex items-start justify-between gap-3 px-3 py-2 rounded-lg border text-xs ${
                  isBlocker
                    ? "bg-amber-50/70 border-amber-200 text-amber-900 dark:bg-amber-500/15 dark:border-amber-400/35 dark:text-amber-200"
                    : "bg-canvas border-border/60 text-ink"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium leading-snug">
                    {formatActionLabel(log)}
                  </div>
                  {(log.actor_name || log.actor_id) && (
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      操作人：{log.actor_name ?? log.actor_id}
                    </div>
                  )}
                </div>
                <span className="font-mono-num text-[11px] text-ink-muted shrink-0 whitespace-nowrap">
                  {(log.created_at ?? log.occurred_at)
                    ? String(log.created_at ?? log.occurred_at).slice(0, 16).replace("T", " ")
                    : "—"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
