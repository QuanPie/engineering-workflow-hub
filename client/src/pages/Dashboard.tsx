import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RefreshButton } from "../components/RefreshButton";
import { getDashboardStats, listCases } from "../api";
import type { Case, DashboardStats } from "../types";
import { WorkflowPipelineStepper, type PipelineStage } from "../components/WorkflowPipeline";
import { FloorplanOverview, type FloorplanZone } from "../components/FloorplanOverviewWidget";
import { StatusBadge } from "../components/StatusBadge";
import { useI18n } from "../i18n";
import { isInternalSelfCloseCase } from "../constants/caseStatuses";
import { SortableTh } from "../components/SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type EmergencySortKey = "case_no" | "description" | "status" | "due_date" | "engineer";

const STATUS_LABEL: Record<string, string> = {
  pending_triage: "待確認",
  new: "新建立",
  returned_triage: "簽核退回（待補件）",
  processing: "處理中",
  submitted: "待內部驗證",
  internally_closed: "內部結案",
  externally_closed: "外部結案",
  merged: "已合併",
  voided: "已作廢",
};

const STATUS_DOT: Record<string, string> = {
  pending_triage: "bg-ink-muted",
  new: "bg-primary",
  returned_triage: "bg-danger",
  processing: "bg-warning",
  submitted: "bg-primary",
  internally_closed: "bg-success",
  externally_closed: "bg-success",
  merged: "bg-ink-muted",
  voided: "bg-ink-muted",
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [cases, setCases] = useState<Case[]>([]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activePipeline, setActivePipeline] = useState<string | null>(null);
  const pipelineResultRef = useRef<HTMLElement | null>(null);
  const { sortKey: emSortKey, sortDir: emSortDir, toggleSort: toggleEmSort } = useTableSort<EmergencySortKey>();

  useEffect(() => {
    if (activePipeline) {
      window.requestAnimationFrame(() => {
        pipelineResultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }, [activePipeline]);
  const load = async (): Promise<boolean> => {
    try {
      const [s, cRes] = await Promise.all([getDashboardStats(), listCases({})]);
      setStats(s);
      setCases(cRes.data ?? []);
      return true;
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
      return false;
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const trendData = useMemo(() => {
    const activeCases = cases.filter((c) => c.status !== "merged" && c.status !== "voided");
    const total = activeCases.length;
    const completed = activeCases.filter(
      (c) => c.status === "externally_closed" || isInternalSelfCloseCase(c),
    ).length;
    const completionRate = total > 0 ? Math.round((completed / total) * 1000) / 10 : 0;

    const toWeekKey = (dateStr: string) => {
      const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) return null;
      const day = d.getUTCDay();
      const diffToMon = (day + 6) % 7;
      d.setUTCDate(d.getUTCDate() - diffToMon);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    };

    const buckets = new Map<string, { week: string; label: string; created: number; closed: number }>();
    const ensure = (wk: string) => {
      if (!buckets.has(wk)) {
        buckets.set(wk, { week: wk, label: wk.slice(5).replace("-", "/"), created: 0, closed: 0 });
      }
      return buckets.get(wk)!;
    };

    for (const c of activeCases) {
      if (c.reported_at) {
        const wk = toWeekKey(String(c.reported_at));
        if (wk) ensure(wk).created += 1;
      }
      const closedDate =
        c.status === "externally_closed"
          ? (c.external_handover_date ?? c.externally_closed_at ?? c.internally_closed_at)
          : isInternalSelfCloseCase(c)
            ? c.internally_closed_at
            : null;
      if (closedDate) {
        const wk = toWeekKey(String(closedDate));
        if (wk) ensure(wk).closed += 1;
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => a.week.localeCompare(b.week));
    let runningOpen = 0;
    const series = sorted.map((s) => {
      runningOpen = Math.max(0, runningOpen + s.created - s.closed);
      return { ...s, remaining: runningOpen };
    });

    const maxVal = Math.max(...series.flatMap((s) => [s.created, s.closed]), 1);
    const maxRemaining = Math.max(...series.map((s) => s.remaining), 1);
    const totalCreated = series.reduce((acc, s) => acc + s.created, 0);
    const totalClosed = series.reduce((acc, s) => acc + s.closed, 0);
    const avgCreated = series.length > 0 ? Math.round((totalCreated / series.length) * 10) / 10 : 0;
    const avgClosed = series.length > 0 ? Math.round((totalClosed / series.length) * 10) / 10 : 0;

    return { total, completed, completionRate, series, maxVal, maxRemaining, avgCreated, avgClosed };
  }, [cases]);

  const chartSvg = useMemo(() => {
    const series = trendData.series;
    if (series.length === 0) return null;
    const w = 640;
    const h = 200;
    const padL = 40;
    const padR = 40;
    const padT = 22;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxV = Math.max(trendData.maxVal, 1);
    const maxRem = Math.max(trendData.maxRemaining, 1);

    const toPts = (vals: number[], yMax: number) =>
      vals.map((v, i) => ({
        x: series.length === 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW,
        y: padT + plotH - (v / yMax) * plotH,
        v,
      }));

    const buildSmoothLine = (pts: { x: number; y: number }[]) => {
      if (pts.length === 0) return "";
      if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = (p0.x + p1.x) / 2;
        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
      return d;
    };

    const buildArea = (pts: { x: number; y: number }[]) => {
      if (pts.length < 2) return "";
      const baseY = padT + plotH;
      return `${buildSmoothLine(pts)} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;
    };

    const createdPts = toPts(series.map((s) => s.created), maxV);
    const closedPts = toPts(series.map((s) => s.closed), maxV);
    const remainingPts = toPts(series.map((s) => s.remaining), maxRem);
    const gridVals = [0, Math.round(maxV / 2), maxV];
    const remGridVals = [0, Math.round(maxRem / 2), maxRem];

    return {
      w,
      h,
      padL,
      padR,
      padT,
      plotH,
      maxV,
      maxRem,
      gridVals,
      remGridVals,
      createdPts,
      closedPts,
      remainingPts,
      createdPath: buildSmoothLine(createdPts),
      closedPath: buildSmoothLine(closedPts),
      remainingPath: buildSmoothLine(remainingPts),
      createdArea: buildArea(createdPts),
      closedArea: buildArea(closedPts),
    };
  }, [trendData]);

  if (error) {
    return (
      <div className="p-6 bg-danger-bg border border-danger/30 text-danger rounded-2xl">
        載入失敗：{error}
      </div>
    );
  }
  if (!stats) {
    return <div className="p-6 text-ink-muted">載入中...</div>;
  }

  const { open, lists, engineer_load, pending_me, emergencies: emMeta, overdue: overdueMeta, handovers } = stats;
  const emergencies = sortRows(lists.emergencies ?? [], emSortKey, emSortDir, (c, key) => {
    switch (key) {
      case "case_no": return c.case_no ?? "";
      case "description": return c.description ?? "";
      case "status": return STATUS_LABEL[c.status] ?? c.status ?? "";
      case "due_date": return c.due_date ? String(c.due_date).slice(0, 10) : "";
      case "engineer": return c.responsible_engineer_name || c.responsible_engineer_id || "";
    }
  });
  const today = stats.today;

  const pendingCards = [
    {
      key: "new",
      icon: "how_to_reg",
      label: "待簽核派工",
      desc: "新通報建案，待主管簽核進入追蹤",
      count: cases.filter((c) => c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage").length,
      to: "/cases?status=new",
      tone:
        cases.some((c) => c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage")
          ? "text-primary bg-primary-light"
          : "text-ink-muted bg-surface-muted",
    },
    {
      key: "submitted",
      icon: "fact_check",
      label: "待內部驗證",
      desc: "工程師已提交，待結案或退回",
      count: pending_me.awaiting_internal_verify,
      to: "/cases?status=submitted",
      tone: pending_me.awaiting_internal_verify > 0 ? "text-primary bg-primary-light" : "text-ink-muted bg-surface-muted",
    },
    {
      key: "stale",
      icon: "hourglass_empty",
      label: "停滯需追蹤",
      desc: `處理中 >${stats.thresholds.stale_processing_days} 天無動靜`,
      count: pending_me.needs_blocker_review,
      to: "/cases?tab=stale",
      tone: pending_me.needs_blocker_review > 0 ? "text-warning bg-warning-bg" : "text-ink-muted bg-surface-muted",
    },
    {
      key: "blocked",
      icon: "block",
      label: "卡關需介入",
      desc: "人工登記卡關中，待主管協調",
      count: cases.filter((c) => (c.active_blocker_count ?? 0) > 0).length,
      to: "/cases?blocked=1",
      tone: cases.some((c) => (c.active_blocker_count ?? 0) > 0)
        ? "text-warning bg-warning-bg"
        : "text-ink-muted bg-surface-muted",
    },
    {
      key: "handover",
      icon: "event_available",
      label: "預定點交待登記",
      desc: "預定點交日已到，待登記結果",
      count: pending_me.pending_handover_results,
      to: handovers?.[0]?.id ? `/cases?handoverId=${handovers[0].id}` : "/cases?status=internally_closed",
      tone: pending_me.pending_handover_results > 0 ? "text-primary bg-primary-light" : "text-ink-muted bg-surface-muted",
    },
  ];

  const maxLoad = Math.max(...engineer_load.map((e) => e.open_count), 1);
  const statusOrder = ["pending_triage", "new", "returned_triage", "processing", "submitted", "internally_closed", "externally_closed", "merged", "voided"];
  const statusMap = open.all_by_status ?? open.by_status;

  const pipelineStages: PipelineStage[] = [
    { key: "new", label: t("dash.pipe.dispatch"), owner: t("dash.owner.pm"), count: cases.filter((c) => c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage").length },
    {
      key: "processing",
      label: t("dash.pipe.fix"),
      owner: t("dash.owner.field"),
      count: cases.filter((c) => c.status === "processing").length,
      blockedCount: cases.filter((c) => c.status === "processing" && (c.active_blocker_count ?? 0) > 0).length,
    },
    { key: "submitted", label: t("dash.pipe.verify"), owner: t("dash.owner.pmReview"), count: cases.filter((c) => c.status === "submitted").length },
    { key: "internally_closed", label: t("dash.pipe.internalClose"), owner: t("dash.owner.pm"), count: cases.filter((c) => c.status === "internally_closed").length },
    { key: "externally_closed", label: t("dash.pipe.handover"), owner: t("dash.owner.client"), count: cases.filter((c) => c.status === "externally_closed").length },
  ];

  const pipelineFilteredCases = activePipeline
    ? cases.filter((c) =>
        activePipeline === "new"
          ? c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage"
          : c.status === activePipeline,
      )
    : [];

  const floorplanZones: FloorplanZone[] = [
    {
      code: "A-01",
      name: "一樓大廳東側",
      x: 28,
      y: 32,
      radius: 17,
      cases: cases.slice(0, Math.ceil(cases.length / 3)).map((c) => ({
        id: c.id,
        description: c.description,
        status: c.status,
        areaCode: "A-01",
        areaName: "一樓大廳東側",
      })),
    },
    {
      code: "A-02",
      name: "一樓電梯廳",
      x: 70,
      y: 34,
      radius: 15,
      cases: cases.slice(Math.ceil(cases.length / 3), Math.ceil((cases.length * 2) / 3)).map((c) => ({
        id: c.id,
        description: c.description,
        status: c.status,
        areaCode: "A-02",
        areaName: "一樓電梯廳",
      })),
    },
    {
      code: "B-01",
      name: "地下室機房區",
      x: 48,
      y: 72,
      radius: 18,
      cases: cases.slice(Math.ceil((cases.length * 2) / 3)).map((c) => ({
        id: c.id,
        description: c.description,
        status: c.status,
        areaCode: "B-01",
        areaName: "地下室機房區",
      })),
    },
  ];

  return (
    <div className="space-y-6 pb-16">
      {/* 頁面標頭 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] text-ink">{t("dash.title")}</h1>
          <p className="text-[13px] text-ink-muted mt-0.5 font-mono-num">
            {t("dash.today")} {today}｜{t("dash.pending")} {pending_me.total} {t("dash.unit")}｜{t("dash.emergency")} {emMeta.total} {t("dash.unit")}｜{t("dash.overdue")} {overdueMeta.total} {t("dash.unit")}｜{t("dash.open")} {open.total} {t("dash.unit")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={load} />
        </div>
      </div>

      {/* PM 專屬互動式流程管線（對齊 CaseDetail Stepper 節點樣式） */}
      <WorkflowPipelineStepper
        stages={pipelineStages}
        onSelect={(key) => {
          if (key) navigate(`/cases?status=${key}`);
        }}
      />

      {/* Section 1: 待我處理 */}
      <section>
        <h2 className="text-[18px] leading-[26px] font-semibold tracking-[-0.015em] text-ink mb-3">待我處理</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {pendingCards.map((card) => (
            <Link
              key={card.key}
              to={card.to}
              className="bg-surface border border-border/80 rounded-3xl p-4 apple-shadow-card hover:border-primary/40 transition-[border-color,transform] duration-200 apple-ease flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${card.tone}`}>
                  <span className="material-symbols-outlined text-[20px]">{card.icon}</span>
                </span>
                <span className="text-[28px] leading-none font-bold font-mono-num text-ink">
                  {card.count}
                </span>
              </div>
              <div>
                <div className="text-sm font-semibold text-ink">{card.label}</div>
                <div className="text-xs text-ink-muted mt-0.5">{card.desc}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Section 1.5: 缺失增長與改善速度趨勢圖 + 完成比例 */}
      <section className="bg-surface border border-border/80 rounded-3xl p-5 space-y-4 apple-shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[20px]">monitoring</span>
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold tracking-[-0.015em] text-ink">缺失增長與改善趨勢</h2>
              <p className="text-xs text-ink-muted">依提出日期與結案日期按週統計新增、改善與剩餘未結案曲線（滑鼠懸停檢視細節）</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-primary inline-block" />
              <span className="text-ink-muted">新增缺失（週均 <strong className="font-mono-num text-ink">{trendData.avgCreated}</strong> 件）</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-success inline-block" />
              <span className="text-ink-muted">改善結案（週均 <strong className="font-mono-num text-ink">{trendData.avgClosed}</strong> 件）</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-warning inline-block" />
              <span className="text-ink-muted">剩餘未結案（<strong className="font-mono-num text-warning">{trendData.total - trendData.completed}</strong> 件）</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-center">
          {/* 完成比例摘要卡 */}
          <div className="bg-surface-muted/60 border border-border rounded-2xl p-4 space-y-3">
            <div className="text-xs font-semibold text-ink-muted">目前整體完成比例</div>
            <div className="flex items-baseline gap-2">
              <span className="text-[32px] leading-none font-bold font-mono-num text-success">
                {trendData.completionRate}%
              </span>
              <span className="text-xs font-mono-num text-ink-muted">
                ({trendData.completed} / {trendData.total} 件)
              </span>
            </div>
            <div className="h-2.5 bg-surface rounded-full overflow-hidden border border-border/60">
              <div
                className="h-full bg-success rounded-full transition-[width]"
                style={{ width: `${trendData.completionRate}%` }}
              />
            </div>
            <div className="text-xs text-ink-muted">
              {trendData.avgClosed >= trendData.avgCreated
                ? "改善速度高於或等於新增速度，整體收斂中"
                : "新增速度高於改善速度，需留意積壓風險"}
            </div>
          </div>

          {/* 流暢折線圖（按週切分，Hover 顯示節點與數據） */}
          <div className="lg:col-span-3 relative" onMouseLeave={() => setHoverIdx(null)}>
            {!chartSvg ? (
              <div className="text-sm text-ink-muted py-10 text-center">尚無足夠日期資料可繪製趨勢圖</div>
            ) : (
              <div className="relative w-full">
                {hoverIdx !== null && trendData.series[hoverIdx] && (
                  <div className="absolute top-1 right-1 z-10 apple-material apple-hairline apple-shadow-float rounded-2xl px-2.5 py-1 text-[11px] sm:text-xs flex flex-wrap items-center gap-2 sm:gap-3 pointer-events-none">
                    <span className="font-mono-num font-semibold text-ink">
                      {trendData.series[hoverIdx].week} 週
                    </span>
                    <span className="font-mono-num text-primary font-semibold">
                      新增 {trendData.series[hoverIdx].created}
                    </span>
                    <span className="font-mono-num text-success font-semibold">
                      改善 {trendData.series[hoverIdx].closed}
                    </span>
                    <span className="font-mono-num text-warning font-semibold">
                      剩餘 {trendData.series[hoverIdx].remaining}
                    </span>
                  </div>
                )}
                <svg
                  viewBox={`0 0 ${chartSvg.w} ${chartSvg.h}`}
                  className="w-full h-44 sm:h-52"
                  role="img"
                  aria-label="缺失增長與改善趨勢折線圖"
                >
                  <defs>
                    <linearGradient id="gradCreated" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--color-primary-text, #1E4F8A)" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="var(--color-primary-text, #1E4F8A)" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="gradClosed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#146C2E" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#146C2E" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* 水平格線與 Y 軸刻度 */}
                  {chartSvg.gridVals.map((gv, idx) => {
                    const y = chartSvg.padT + chartSvg.plotH - (gv / chartSvg.maxV) * chartSvg.plotH;
                    return (
                      <g key={idx}>
                        <line
                          x1={chartSvg.padL}
                          y1={y}
                          x2={chartSvg.w - chartSvg.padR}
                          y2={y}
                          stroke="var(--color-border)"
                          strokeDasharray="3 3"
                          strokeOpacity="0.6"
                        />
                        <text
                          x={chartSvg.padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-ink-muted text-[10px] font-mono-num"
                        >
                          {gv}
                        </text>
                        <text
                          x={chartSvg.w - chartSvg.padR + 8}
                          y={y + 4}
                          textAnchor="start"
                          className="fill-warning text-[10px] font-mono-num"
                        >
                          {chartSvg.remGridVals[idx]}
                        </text>
                      </g>
                    );
                  })}

                  {/* 漸層填滿 */}
                  {chartSvg.createdArea && <path d={chartSvg.createdArea} fill="url(#gradCreated)" />}
                  {chartSvg.closedArea && <path d={chartSvg.closedArea} fill="url(#gradClosed)" />}

                  {/* 平滑曲線 */}
                  <path
                    d={chartSvg.createdPath}
                    fill="none"
                    stroke="var(--color-primary-text, #1E4F8A)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d={chartSvg.closedPath}
                    fill="none"
                    stroke="#146C2E"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d={chartSvg.remainingPath}
                    fill="none"
                    stroke="#B26A00"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                    strokeLinecap="round"
                  />

                  {/* Hover 垂直導線與僅在 Hover 顯示的節點 */}
                  {hoverIdx !== null && chartSvg.createdPts[hoverIdx] && (
                    <g className="pointer-events-none">
                      <line
                        x1={chartSvg.createdPts[hoverIdx].x}
                        y1={chartSvg.padT}
                        x2={chartSvg.createdPts[hoverIdx].x}
                        y2={chartSvg.padT + chartSvg.plotH}
                        stroke="var(--color-primary-text, #1E4F8A)"
                        strokeDasharray="3 3"
                        strokeOpacity="0.4"
                      />
                      <circle
                        cx={chartSvg.createdPts[hoverIdx].x}
                        cy={chartSvg.createdPts[hoverIdx].y}
                        r="4.5"
                        fill="var(--color-surface)"
                        stroke="var(--color-primary-text, #0071E3)"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx={chartSvg.closedPts[hoverIdx].x}
                        cy={chartSvg.closedPts[hoverIdx].y}
                        r="4.5"
                        fill="var(--color-surface)"
                        stroke="var(--color-success)"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx={chartSvg.remainingPts[hoverIdx].x}
                        cy={chartSvg.remainingPts[hoverIdx].y}
                        r="4.5"
                        fill="var(--color-surface)"
                        stroke="var(--color-warning)"
                        strokeWidth="2.5"
                      />
                    </g>
                  )}

                  {/* X 軸日期標籤與透明 Hover 感應區 */}
                  {trendData.series.map((s, i) => {
                    const cp = chartSvg.createdPts[i];
                    const stepW =
                      trendData.series.length > 1
                        ? (chartSvg.w - chartSvg.padL - chartSvg.padR) / (trendData.series.length - 1)
                        : chartSvg.w;
                    const showLabel =
                      trendData.series.length <= 10 || i === 0 || i === trendData.series.length - 1 || i % 2 === 0;
                    return (
                      <g key={s.week}>
                        {showLabel && (
                          <text
                            x={cp.x}
                            y={chartSvg.h - 6}
                            textAnchor="middle"
                            className="fill-ink-muted text-[10px] font-mono-num"
                          >
                            {s.label}
                          </text>
                        )}
                        <rect
                          x={cp.x - stepW / 2}
                          y={chartSvg.padT}
                          width={stepW}
                          height={chartSvg.plotH + 20}
                          fill="transparent"
                          className="cursor-crosshair"
                          onMouseEnter={() => setHoverIdx(i)}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: 緊急與急件 */}
      <section className="bg-surface border border-border/80 rounded-3xl overflow-hidden apple-shadow-card">
        <div className="px-5 py-3.5 border-b border-border/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-danger text-[20px]">warning</span>
            <h2 className="text-[18px] leading-[26px] font-semibold tracking-[-0.015em] text-ink">緊急與急件</h2>
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold font-mono-num bg-danger-bg text-danger">
              {emMeta.total}
            </span>
          </div>
          <Link to="/cases?emergency=1" className="text-xs font-semibold text-primary hover:underline">
            查看全部 →
          </Link>
        </div>

        {emergencies.length === 0 ? (
          <div className="p-6 text-center text-sm text-ink-muted">目前沒有緊急或急件案件</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-muted/60 border-b border-border text-xs font-semibold text-ink-muted">
                  <SortableTh sortKey="case_no" activeKey={emSortKey} sortDir={emSortDir} onToggle={toggleEmSort} label="案件編號" className="py-2.5 px-4 whitespace-nowrap" />
                  <SortableTh sortKey="description" activeKey={emSortKey} sortDir={emSortDir} onToggle={toggleEmSort} label="缺失描述" className="py-2.5 px-4 whitespace-nowrap" />
                  <SortableTh sortKey="status" activeKey={emSortKey} sortDir={emSortDir} onToggle={toggleEmSort} label="狀態" className="py-2.5 px-4 whitespace-nowrap" />
                  <SortableTh sortKey="due_date" activeKey={emSortKey} sortDir={emSortDir} onToggle={toggleEmSort} label="預計改善日" className="py-2.5 px-4 whitespace-nowrap" />
                  <SortableTh sortKey="engineer" activeKey={emSortKey} sortDir={emSortDir} onToggle={toggleEmSort} label="負責工程師" className="py-2.5 px-4 whitespace-nowrap" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-sm">
                {emergencies.slice(0, 8).map((c) => (
                  <tr key={c.id} className="hover:bg-surface-muted/60 transition-colors">
                    <td className="py-3 px-4 font-mono-num font-medium text-primary">
                      <Link to={`/cases/${c.id}`} className="hover:underline">
                        {c.case_no}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-ink max-w-md truncate">{c.description}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium bg-danger-bg text-danger">
                        {STATUS_LABEL[c.status] ?? c.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-ink-muted">
                      {c.due_date ? String(c.due_date).slice(0, 10) : "-"}
                    </td>
                    <td className="py-3 px-4 text-ink-muted">{c.responsible_engineer_name || c.responsible_engineer_id || "未指派"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 3: 總覽 */}
      <section>
        <h2 className="text-[18px] leading-[26px] font-semibold tracking-[-0.015em] text-ink mb-3">總覽</h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* 工程師負載 */}
          <div className="bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-card">
            <h3 className="text-sm font-semibold text-ink mb-3">工程師負載（未結案）</h3>
            <div className="space-y-3">
              {engineer_load.map((e) => (
                <div key={e.engineer_id ?? "unassigned"} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-ink">{e.engineer_id ?? "未指派"}</span>
                    <span className="font-mono-num text-ink-muted">{e.open_count} 件</span>
                  </div>
                  <div className="h-2 bg-surface-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${Math.round((e.open_count / maxLoad) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 全場狀態分布 */}
          <div className="bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-card">
            <h3 className="text-sm font-semibold text-ink mb-3">全場狀態分布</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              {statusOrder.map((st) => (
                <div key={st} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${STATUS_DOT[st] ?? "bg-ink-muted"}`} />
                    <span className="text-ink-muted text-xs">{STATUS_LABEL[st] ?? st}</span>
                  </div>
                  <span className="font-mono-num font-semibold text-ink text-xs">
                    {statusMap[st] ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 區域點交準備度 */}
          <div className="bg-surface border border-border/80 rounded-3xl p-5 apple-shadow-card">
            <h3 className="text-sm font-semibold text-ink mb-3">區域點交準備度</h3>
            {(!handovers || handovers.length === 0) ? (
              <div className="text-xs text-ink-muted py-4">
                目前沒有預定點交批次（可於點交模組建立）
              </div>
            ) : (
              <div className="space-y-2.5">
                {handovers.map((h) => {
                  const isOverdue = Boolean(h.planned_date && String(h.planned_date).slice(0, 10) < today);
                  return (
                    <Link
                      key={h.id}
                      to={`/cases?handoverId=${h.id}`}
                      className="flex items-center justify-between text-xs border-b border-border/60 py-2 px-2 -mx-2 rounded-xl hover:bg-surface-muted/60 hover:text-primary transition-colors"
                    >
                      <span className="font-medium text-ink">{h.name}</span>
                      <span className="font-mono-num text-ink-muted">
                        <span className={isOverdue ? "text-danger font-semibold" : ""}>
                          {h.planned_date ?? "-"}
                        </span>
                        （{h.ready_count ?? 0}/{h.total_cases ?? 0}）
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
