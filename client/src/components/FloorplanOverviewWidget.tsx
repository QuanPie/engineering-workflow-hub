import React, { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "./StatusBadge";

export interface FloorplanCaseItem {
  id: string;
  description: string;
  status: string;
  areaCode: string;
  areaName: string;
}

export interface FloorplanZone {
  code: string;
  name: string;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  radius: number; // percentage radius for soft gradient
  cases: FloorplanCaseItem[];
}

interface FloorplanOverviewProps {
  zones: FloorplanZone[];
}

export function FloorplanOverview({ zones }: FloorplanOverviewProps) {
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [pinnedCode, setPinnedCode] = useState<string | null>(zones[0]?.code ?? null);

  const activeCode = pinnedCode ?? hoveredCode;
  const activeZone = zones.find((z) => z.code === activeCode) ?? null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: PDF/CAD Soft-Gradient Zone Map */}
      <div className="lg:col-span-8 bg-surface rounded-3xl border border-border/80 apple-shadow-card overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-canvas">
          <div>
            <h3 className="text-sm font-bold text-ink">
              PDF / CAD 平面圖進度總覽（漸層軟邊界切片）
            </h3>
            <p className="text-xs text-ink-muted">
              滑鼠移入區域即時預覽缺失，點擊區域可「定住面板」進行派工
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500/70" /> 卡關/急件
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" /> 待處理
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" /> 已準備
            </span>
          </div>
        </div>

        <div className="relative h-[420px] bg-surface-muted/60 overflow-hidden select-none">
          {/* Subtle CAD-like grid background */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id="cad-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path
                  d="M 32 0 L 0 0 0 32"
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="0.7"
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#cad-grid)" />
            {/* Architectural schematic lines */}
            <rect
              x="8%"
              y="10%"
              width="84%"
              height="80%"
              fill="none"
              stroke="#64748B"
              strokeWidth="2"
            />
            <line x1="48%" y1="10%" x2="48%" y2="90%" stroke="#64748B" strokeWidth="1.5" strokeDasharray="6 4" />
            <line x1="8%" y1="52%" x2="92%" y2="52%" stroke="#64748B" strokeWidth="1.5" strokeDasharray="6 4" />
          </svg>

          {/* Soft Gradient Zones */}
          {zones.map((zone) => {
            const openCount = zone.cases.filter(
              (c) => c.status !== "closed" && c.status !== "voided"
            ).length;
            const hasBlocked = zone.cases.some((c) => c.status === "blocked");
            const isPinned = pinnedCode === zone.code;
            const isHovered = hoveredCode === zone.code;

            const colorRgba = hasBlocked
              ? "rgba(186, 26, 26, 0.32)"
              : openCount > 0
              ? "rgba(217, 119, 6, 0.30)"
              : "rgba(20, 108, 46, 0.26)";

            const badgeBg = hasBlocked
              ? "bg-danger text-white"
              : openCount > 0
              ? "bg-amber-600 text-white"
              : "bg-emerald-700 text-white";

            return (
              <button
                key={zone.code}
                type="button"
                onMouseEnter={() => setHoveredCode(zone.code)}
                onMouseLeave={() => setHoveredCode(null)}
                onClick={() => setPinnedCode(isPinned ? null : zone.code)}
                style={{
                  left: `${zone.x}%`,
                  top: `${zone.y}%`,
                  width: `${zone.radius * 2}%`,
                  height: `${zone.radius * 2}%`,
                  background: `radial-gradient(circle, ${colorRgba} 0%, rgba(255,255,255,0) 72%)`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex flex-col items-center justify-center transition-transform cursor-pointer ${
                  isPinned || isHovered ? "scale-105 z-20" : "z-10"
                }`}
              >
                <div
                  className={`px-2.5 py-1 rounded-xl apple-shadow-card border text-xs font-bold flex items-center gap-1.5 ${
                    isPinned
                      ? "bg-primary text-white border-primary ring-4 ring-primary/25"
                      : "bg-surface text-ink border-border"
                  }`}
                >
                  <span className="font-mono-num">{zone.code}</span>
                  <span className="hidden sm:inline font-medium">{zone.name}</span>
                  <span className={`px-1.5 py-0.5 rounded-xl text-[11px] font-mono-num ${badgeBg}`}>
                    {openCount} 件
                  </span>
                </div>
              </button>
            );
          })}

          <div className="absolute bottom-3 left-3 bg-surface border border-border/80 rounded-2xl px-3 py-1.5 text-xs text-ink-muted apple-shadow-card inline-flex items-center gap-1.5">
            {pinnedCode ? (
              <>
                <span className="material-symbols-outlined !text-[14px] text-primary">push_pin</span>
                <span>已定住區域 {pinnedCode}（再次點擊該區可解除定住）</span>
              </>
            ) : (
              "滑鼠移入區域預覽，點擊可定住右側面板"
            )}
          </div>
        </div>
      </div>

      {/* Right: Pinned / Hovered Zone Detail Panel */}
      <div className="lg:col-span-4 bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 flex flex-col justify-between space-y-4">
        {activeZone ? (
          <>
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-primary bg-primary-light px-2 py-0.5 rounded-xl">
                      {activeZone.code}
                    </span>
                    {pinnedCode === activeZone.code && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary">
                        <span className="material-symbols-outlined !text-[14px]">push_pin</span>
                        <span>已定住</span>
                      </span>
                    )}
                  </div>
                  <h4 className="text-base font-bold text-ink mt-1">
                    {activeZone.name}
                  </h4>
                </div>
                <span className="text-xs font-mono-num font-semibold text-ink-muted">
                  共 {activeZone.cases.length} 件
                </span>
              </div>

              {activeZone.cases.length === 0 ? (
                <div className="py-8 text-center text-sm text-ink-muted">
                  此區域目前無未結案缺失，已達點交準備狀態。
                </div>
              ) : (
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {activeZone.cases.map((c) => (
                    <Link
                      key={c.id}
                      to={`/cases/${c.id}`}
                      className="block rounded-2xl border border-border p-3 hover:border-primary hover:bg-surface-muted/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-xs font-bold text-ink-muted">
                          #{c.id.slice(0, 8)}
                        </span>
                        <StatusBadge status={c.status} />
                      </div>
                      <p className="text-sm font-medium text-ink mt-1 line-clamp-2">
                        {c.description}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-border/50 flex items-center gap-2">
              <Link
                to={`/cases?area=${encodeURIComponent(activeZone.code)}`}
                className="flex-1 min-h-[48px] rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold flex items-center justify-center transition-[background-color,transform] active:scale-[0.98] apple-ease"
              >
                安排工項 / 檢視該區案件
              </Link>
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-sm text-ink-muted">
            請將滑鼠移入或點擊左側平面圖的任一區域，以檢視該區缺失與進度。
          </div>
        )}
      </div>
    </div>
  );
}
