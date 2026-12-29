import { useState } from "react";
import type { CaseBlockerItem, CaseDetail } from "../types";
import { EVIDENCE_PHASE_LABEL } from "../constants/caseStatuses";
import { UserAvatar } from "./UserAvatar";

interface CaseAuditTimelineProps {
  caseData: CaseDetail;
  activeBlockers: CaseBlockerItem[];
  isInternalSelfClose: boolean;
  statusLabel: Record<string, string>;
}

const KEY_AUDIT_ACTIONS = new Set([
  "created",
  "imported",
  "manager_approve_tracking",
  "manager_reject_return",
  "manager_void_case",
  "blocker_start",
  "blocker_end",
  "return",
  "internal_close",
  "handover_pass",
  "handover_fail",
  "handover_correction",
  "status",
  "status_change",
]);

function formatAuditActionLabel(
  log: NonNullable<CaseDetail["audit_logs"]>[number],
  statusLabel: Record<string, string>
): string {
  switch (log.action) {
    case "imported":
      return "Google Sheet 匯入建案";
    case "created":
      return "通報建案";
    case "status":
    case "status_change":
      return `狀態變更：${log.old_value ? (statusLabel[log.old_value] ?? log.old_value) : "—"} → ${log.new_value ? (statusLabel[log.new_value] ?? log.new_value) : "—"}`;
    case "manager_approve_tracking":
      return `工程主管確認簽核進入追蹤（指派：${log.new_value_label ?? log.new_value ?? "—"}）`;
    case "manager_reject_return":
      return "簽核退回補件";
    case "manager_void_case":
      return "工程主管作廢案件";
    case "assign":
      return `變更派工設定（${log.new_value_label ?? log.new_value ?? "—"}）`;
    case "blocker_start":
      return `登記卡關：${log.new_value ?? ""}`;
    case "blocker_end":
      return `解除卡關：${log.old_value ?? ""}`;
    case "internal_close":
      return `內部結案（原因：${log.new_value ?? "—"}）`;
    case "return":
      return "內部退回重工（Rework）";
    case "handover_pass":
      return "外部點交通過（結案鎖定）";
    case "handover_fail":
      return "外部點交未過（退回重工）";
    case "handover_correction":
      return "點交更正退回（恢復內部結案）";
    case "correct_handover_case":
      return "更正已完成點交";
    case "handover_added":
      return "加入點交批次";
    case "handover_removed":
      return "移出點交批次";
    case "handover_cancelled":
      return "所屬點交批次已取消";
    case "evidence_upload":
      return "上傳照片證據";
    case "evidence_phase_change":
      return `變更照片階段：${log.old_value ? (EVIDENCE_PHASE_LABEL[log.old_value] ?? log.old_value) : "—"} → ${log.new_value ? (EVIDENCE_PHASE_LABEL[log.new_value] ?? log.new_value) : "—"}`;
    case "evidence_unlink":
      return "移除照片關聯";
    case "evidence_void":
      return "作廢照片證據";
    case "engineer_change":
      return `變更負責工程師：${log.old_value_label ?? log.old_value ?? "—"} → ${log.new_value_label ?? log.new_value ?? "—"}`;
    case "contractor_change":
      return `變更承攬廠商：${log.old_value ?? "—"} → ${log.new_value ?? "—"}`;
    case "contractor_user_change":
      return `變更承攬商帳號：${log.old_value_label ?? log.old_value ?? "—"} → ${log.new_value_label ?? log.new_value ?? "—"}`;
    case "evidence_whiteboard_edit":
      return "更新照片電子小白板";
    case "channel_bind":
      return `綁定通知管道：${log.new_value ?? "—"}`;
    case "group_binding_upsert":
      return `設定群組綁定：${log.new_value ?? "—"}`;
    case "visibility_change":
      return `可見範圍變更：${log.old_value ?? "—"} → ${log.new_value ?? "—"}`;
    case "location_attach":
      return "綁定正式區域";
    default:
      return log.action;
  }
}

export function CaseAuditTimeline({
  caseData: c,
  activeBlockers,
  isInternalSelfClose,
  statusLabel,
}: CaseAuditTimelineProps) {
  const [blockerDetailOpen, setBlockerDetailOpen] = useState(false);
  const [auditFilter, setAuditFilter] = useState<"all" | "key">("all");

  // 補齊匯入或既有案件的基準建案／結案紀錄，確保每筆案件都有完整生命週期軌跡
  const rawLogs = [...(c.audit_logs ?? [])];
  const hasCreated = rawLogs.some((l) => l.action === "created" || l.action === "imported");
  const syntheticLogs: NonNullable<CaseDetail["audit_logs"]> = [];

  if (c.externally_closed_at && !rawLogs.some((l) => l.action === "handover_pass")) {
    syntheticLogs.push({
      id: `syn_ext_${c.id}`,
      action: "handover_pass",
      actor_id: "system",
      occurred_at: c.externally_closed_at,
      reason: c.source_batch_id ? "外部點交結案（匯入紀錄）" : null,
    });
  }
  if (c.internally_closed_at && !rawLogs.some((l) => l.action === "internal_close")) {
    syntheticLogs.push({
      id: `syn_int_${c.id}`,
      action: "internal_close",
      actor_id: "system",
      new_value: c.cause_id ?? "已驗收",
      occurred_at: c.internally_closed_at,
    });
  }
  if (c.submitted_at && !rawLogs.some((l) => l.new_value === "submitted")) {
    syntheticLogs.push({
      id: `syn_sub_${c.id}`,
      action: "status_change",
      old_value: "processing",
      new_value: "submitted",
      actor_id: c.responsible_engineer_id ?? "engineer",
      actor_name: c.responsible_engineer_name ?? null,
      occurred_at: c.submitted_at,
    });
  }
  if (!hasCreated) {
    syntheticLogs.push({
      id: `syn_create_${c.id}`,
      action: c.source_batch_id ? "imported" : "created",
      actor_id: c.entered_by ?? (c.source_batch_id ? "Google Sheet 匯入" : c.reporter_party_id ?? "system"),
      actor_name: c.entered_by_name ?? null,
      occurred_at: c.reported_at ?? c.created_at ?? "",
      reason: c.source_batch_id ? "由 Google Sheet 匯入建案" : null,
    });
  }

  const fullLogs = [...rawLogs, ...syntheticLogs].sort((a, b) =>
    String(b.occurred_at ?? "").localeCompare(String(a.occurred_at ?? ""))
  );
  const filteredLogs =
    auditFilter === "all" ? fullLogs : fullLogs.filter((log) => KEY_AUDIT_ACTIONS.has(log.action));

  const hasActiveBlocker = activeBlockers.length > 0;
  const primaryBlocker = activeBlockers[0];
  const isReturnedTriage = c.status === "returned_triage";

  const currentStageSummary =
    c.status === "voided"
      ? "已作廢（終態）"
      : c.status === "merged"
        ? "已合併（終態）"
        : isReturnedTriage
          ? "[1] 審核退回補件"
          : c.status === "new" || c.status === "pending_triage"
            ? "[1] 審核進入（待主管簽核）"
            : c.status === "processing"
              ? hasActiveBlocker
                ? `[2] 處理中／${primaryBlocker?.reason_category || "卡關中"}`
                : "[2] 處理中（現場追蹤）"
              : c.status === "submitted"
                ? "[3] 待內部驗證"
                : isInternalSelfClose
                  ? "[4] 內部結案（終態）"
                  : c.status === "internally_closed"
                    ? "[4] 內部結案 → 待外部點交"
                    : "[5] 外部點交結案";

  return (
    <div className="bg-surface border border-border/80 rounded-3xl p-5 space-y-4 apple-shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-[-0.015em] text-ink flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-[20px]">history</span>
          <span>案件進程與稽核軌跡（<span className="font-mono-num">{fullLogs.length}</span>）</span>
        </h2>
        <div className="inline-flex rounded-2xl bg-surface-muted p-1 text-[11px]">
          <button
            type="button"
            onClick={() => setAuditFilter("all")}
            className={`px-2.5 py-1 rounded-xl font-medium transition-[background-color,color,transform] apple-ease ${
              auditFilter === "all" ? "bg-surface text-ink font-semibold apple-shadow-card" : "text-ink-muted hover:text-ink"
            }`}
          >
            全部
          </button>
          <button
            type="button"
            onClick={() => setAuditFilter("key")}
            className={`px-2.5 py-1 rounded-xl font-medium transition-[background-color,color,transform] apple-ease ${
              auditFilter === "key" ? "bg-surface text-ink font-semibold apple-shadow-card" : "text-ink-muted hover:text-ink"
            }`}
          >
            關鍵簽核與卡關
          </button>
        </div>
      </div>

      {/* 合併後的單一「目前階段 ＋ 卡關可收合詳情」卡片 */}
      <div
        className={`rounded-2xl border overflow-hidden ${
          hasActiveBlocker ? "border-blocker-border bg-blocker-bg" : "border-border/60 bg-surface-muted/70"
        }`}
      >
        <button
          type="button"
          disabled={!hasActiveBlocker}
          aria-expanded={hasActiveBlocker ? blockerDetailOpen : undefined}
          aria-label={hasActiveBlocker ? "切換卡關詳情" : "目前階段"}
          onClick={() => {
            if (hasActiveBlocker) setBlockerDetailOpen((v) => !v);
          }}
          className={`w-full text-left flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 ${
            hasActiveBlocker ? "cursor-pointer hover:bg-blocker-bg" : ""
          }`}
        >
          <span className="font-semibold text-ink">
            目前階段：
            <span className={hasActiveBlocker ? "text-blocker" : "text-primary"}>
              {currentStageSummary}
            </span>
          </span>
          {hasActiveBlocker && (
            <span className="text-[11px] font-semibold text-blocker inline-flex items-center gap-0.5">
              <span>{blockerDetailOpen ? "收合卡關詳情" : `檢視卡關詳情 (${activeBlockers.length})`}</span>
              <span className="material-symbols-outlined !text-[15px]">
                {blockerDetailOpen ? "expand_less" : "expand_more"}
              </span>
            </span>
          )}
        </button>

        {hasActiveBlocker && blockerDetailOpen && (
          <div className="px-3 pb-3 pt-2 space-y-2 border-t border-blocker-border text-xs">
            {activeBlockers.map((b) => (
              <div key={b.id} className="space-y-1">
                <div className="font-semibold text-ink">
                  原因：{b.reason_category}
                  {b.note && <span className="font-normal text-ink-muted ml-1.5">（{b.note}）</span>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span>卡在：{b.blocked_by_party_id || b.blocked_by_trade_id || "—"}</span>
                  <span className="font-mono-num">
                    預計可開始日：{b.expected_resume_date ? String(b.expected_resume_date).slice(0, 10) : "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 統一黑色精簡稽核軌跡（含建案與匯入基準紀錄） */}
      <ul className="divide-y divide-border/60 text-sm max-h-80 overflow-y-auto pr-1">
        {filteredLogs.map((log) => {
          const isBlockerLog = log.action === "blocker_start" || log.action === "blocker_end";
          const actionLabel = formatAuditActionLabel(log, statusLabel);

          return (
            <li
              key={log.id}
              onClick={() => {
                if (isBlockerLog && activeBlockers.length > 0) setBlockerDetailOpen(true);
              }}
              className={`py-2.5 flex items-baseline justify-between gap-3 ${
                isBlockerLog && activeBlockers.length > 0
                  ? "cursor-pointer hover:bg-surface-muted/60 rounded-xl px-1 -mx-1"
                  : ""
              }`}
            >
              <div className="flex-1 min-w-0 [overflow-wrap:anywhere]">
                <div className="text-ink">{actionLabel}</div>
                {log.reason && <div className="text-xs text-ink-muted mt-0.5">說明：{log.reason}</div>}
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-mono-num text-ink-muted shrink-0">
                <UserAvatar
                  avatarConfig={log.actor_avatar}
                  name={log.actor_name}
                  actorId={log.actor_id}
                  size="xs"
                />
                <span>{log.actor_name || log.actor_id} · {String(log.occurred_at).slice(0, 16)}</span>
              </span>
            </li>
          );
        })}
        {filteredLogs.length === 0 && <li className="py-3 text-xs text-ink-muted">尚無稽核紀錄</li>}
      </ul>
    </div>
  );
}
