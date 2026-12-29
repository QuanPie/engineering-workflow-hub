import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { isExternalUser, listCases } from "../api";
import { ExternalHandoverPanel } from "../components/handover/ExternalHandoverPanel";
import type { Case } from "../types";
import { taipeiToday } from "../utils/date";
import { isCaseOverdue } from "../constants/caseStatuses";

const ENGINEER_OPEN_STATUSES = ["new", "returned_triage", "processing", "submitted"];
const ENGINEER_DONE_STATUSES = ["internally_closed", "externally_closed"];

function ExternalDashboard() {
  const actor = localStorage.getItem("eng_actor") ?? "";
  return (
    <div className="pb-20 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] text-ink">點交工作台</h1>
          <p className="text-xs text-ink-muted mt-0.5">
            點交簽核與問題通報 · <span className="font-mono-num font-semibold text-ink">{actor}</span>
          </p>
        </div>
        <Link
          to="/report"
          className="min-h-[40px] inline-flex items-center gap-1.5 bg-primary hover:bg-primary-hover text-white font-semibold px-4 py-2 rounded-2xl text-xs transition-[background-color,transform] active:scale-[0.98] apple-ease"
        >
          <span className="material-symbols-outlined text-[18px]">add_circle</span>
          <span>快速通報</span>
        </Link>
      </div>
      <ExternalHandoverPanel />
    </div>
  );
}

export default function EngineerDashboard() {
  return isExternalUser() ? <ExternalDashboard /> : <InternalEngineerDashboard />;
}

function InternalEngineerDashboard() {
  const engId = localStorage.getItem("eng_actor") || localStorage.getItem("eng_id") || "eng_1";
  const [cases, setCases] = useState<Case[]>([]);
  const [returnedIds, setReturnedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    Promise.all([
      listCases({ engineer_id: engId }),
      listCases({ engineer_id: engId, tab: "returned" }),
    ])
      .then(([allRes, retRes]) => {
        if (!on) return;
        setCases(allRes.data ?? []);
        setReturnedIds(new Set((retRes.data ?? []).map((c) => c.id)));
      })
      .catch(() => {
        if (on) setError("載入失敗");
      });
    return () => {
      on = false;
    };
  }, [engId]);

  const metrics = useMemo(() => {
    const today = taipeiToday();
    const active = cases.filter((c) => c.status !== "merged" && c.status !== "voided");
    const open = active.filter((c) => ENGINEER_OPEN_STATUSES.includes(c.status));
    const completed = active.filter((c) => ENGINEER_DONE_STATUSES.includes(c.status));
    const urgentOrOverdue = open.filter(
      (c) =>
        Number(c.is_emergency) === 1 ||
        c.priority === "urgent" ||
        c.priority === "急" ||
        isCaseOverdue(c, today),
    );
    const reportedByMe = active.filter(
      (c) => c.entered_by === engId || c.reporter_person_id === engId,
    );
    const completionRate =
      active.length > 0 ? Math.round((completed.length / active.length) * 1000) / 10 : 0;

    // 依序取：被退回 > 緊急 > 期限最近 Top 7，避免與「我的任務」列表重複
    const topPriorityItems = [...open]
      .sort((a, b) => {
        const aRet = returnedIds.has(a.id) ? 1 : 0;
        const bRet = returnedIds.has(b.id) ? 1 : 0;
        if (aRet !== bRet) return bRet - aRet;
        const aUrg = Number(a.is_emergency) === 1 || a.priority === "urgent" ? 1 : 0;
        const bUrg = Number(b.is_emergency) === 1 || b.priority === "urgent" ? 1 : 0;
        if (aUrg !== bUrg) return bUrg - aUrg;
        return String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999"));
      })
      .slice(0, 7);

    return {
      total: active.length,
      openCount: open.length,
      completedCount: completed.length,
      urgentOrOverdueCount: urgentOrOverdue.length,
      reportedByMeCount: reportedByMe.length,
      completionRate,
      topPriorityItems,
    };
  }, [cases, returnedIds, engId]);

  const cards = [
    {
      label: "手頭待處理",
      value: metrics.openCount,
      icon: "pending_actions",
      tone: "bg-surface text-ink border-border",
      iconTone: "bg-primary-light text-primary",
    },
    {
      label: "緊急 / 逾期提醒",
      value: metrics.urgentOrOverdueCount,
      icon: "warning",
      tone: "bg-danger-bg/40 text-danger border-danger/30",
      iconTone: "bg-danger-bg text-danger",
    },
    {
      label: "累計已完成結案",
      value: metrics.completedCount,
      icon: "verified",
      tone: "bg-success-bg/40 text-success border-success/30",
      iconTone: "bg-success-bg text-success",
    },
    {
      label: "個人通報案件",
      value: metrics.reportedByMeCount,
      icon: "campaign",
      tone: "bg-surface text-ink border-border",
      iconTone: "bg-surface-muted text-primary",
    },
  ];

  return (
    <div className="pb-20 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] text-ink">工程師首頁</h1>
          <p className="text-xs text-ink-muted mt-0.5">
            個人工作概覽與改善貢獻統計 · 工程師{" "}
            <span className="font-mono-num font-semibold text-ink">{engId}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/tasks"
            className="min-h-[40px] inline-flex items-center gap-1.5 bg-surface border border-border hover:bg-surface-muted text-ink font-semibold px-4 py-2 rounded-2xl text-xs transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">task_alt</span>
            <span>前往我的任務</span>
          </Link>
          <Link
            to="/report"
            className="min-h-[40px] inline-flex items-center gap-1.5 bg-primary hover:bg-primary-hover text-white font-semibold px-4 py-2 rounded-2xl text-xs transition-[background-color,transform] active:scale-[0.98] apple-ease"
          >
            <span className="material-symbols-outlined text-[18px]">add_circle</span>
            <span>快速回報</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* 個人工作與貢獻 KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className={`rounded-3xl border p-4 space-y-3 select-none apple-shadow-card ${c.tone}`}>
            <div className="flex items-center justify-between">
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${c.iconTone}`}>
                <span className="material-symbols-outlined text-[20px]">{c.icon}</span>
              </span>
              <span className="text-[28px] leading-none font-bold font-mono-num">{c.value}</span>
            </div>
            <div className="text-xs font-semibold text-ink-muted">{c.label}</div>
          </div>
        ))}
      </div>

      {/* 個人完成率進度條 */}
      <div className="bg-surface border border-border/80 rounded-3xl p-5 space-y-3 select-none apple-shadow-card">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.015em] text-ink">個人負責案件完成率</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              累計已完成 {metrics.completedCount} 件 / 總計 {metrics.total} 件
            </p>
          </div>
          <span className="text-2xl font-bold font-mono-num text-success">
            {metrics.completionRate}%
          </span>
        </div>
        <div className="h-3 bg-surface-muted rounded-full overflow-hidden border border-border/60">
          <div
            className="h-full bg-success rounded-full transition-[width]"
            style={{ width: `${metrics.completionRate}%` }}
          />
        </div>
      </div>

      {/* 最急 / 優先處理 Top 7（不與我的任務重複） */}
      <div className="bg-surface border border-border/80 rounded-3xl p-5 space-y-3 select-none apple-shadow-card">
        <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
          <h2 className="text-base font-semibold tracking-[-0.015em] text-ink">優先關注項目（Top 7）</h2>
          <Link to="/tasks" className="text-xs font-semibold text-primary hover:underline">
            查看全部任務 →
          </Link>
        </div>
        {metrics.topPriorityItems.length === 0 ? (
          <div className="text-sm text-ink-muted py-6 text-center">目前沒有待處理的優先項目</div>
        ) : (
          <div className="space-y-2.5">
            {metrics.topPriorityItems.map((c) => (
              <Link
                key={c.id}
                to={`/cases/${c.id}`}
                className="block border border-border rounded-2xl p-3.5 hover:bg-surface-muted transition-colors"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-sm font-semibold text-primary">{c.case_no}</span>
                  {returnedIds.has(c.id) && (
                    <span className="px-2 py-0.5 rounded-full text-xs bg-warning-bg text-warning font-semibold">
                      被退回
                    </span>
                  )}
                  {(Number(c.is_emergency) === 1 || c.priority === "urgent") && (
                    <span className="px-2 py-0.5 rounded-full text-xs bg-danger-bg text-danger font-semibold">
                      緊急
                    </span>
                  )}
                  {c.due_date && (
                    <span className="text-xs text-ink-muted font-mono-num ml-auto">
                      期限：{String(c.due_date).slice(0, 10)}
                    </span>
                  )}
                </div>
                <div className="text-sm font-medium text-ink mt-1.5 line-clamp-1">{c.description}</div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
