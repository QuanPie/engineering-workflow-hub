import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  deleteHandover,
  listHandoverSigners,
  listHandovers,
  listLocations,
} from "../api";
import { AlertToast } from "../components/AlertToast";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { RefreshButton } from "../components/RefreshButton";
import { HandoverCreateModal } from "../components/handover/HandoverCreateModal";
import { HandoverEditModal } from "../components/handover/HandoverEditModal";
import { EntityCard } from "../components/entity/EntityCard";
import type { HandoverSigner, HandoverSummary, LocationItem } from "../types";

type StatusFilter = "all" | "planned" | "completed";

export default function HandoversPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [handovers, setHandovers] = useState<HandoverSummary[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [signerOptions, setSignerOptions] = useState<HandoverSigner[]>([]);
  const [loading, setLoading] = useState(true);
  const rawStatus = searchParams.get("status");
  const statusFilter: StatusFilter =
    rawStatus === "planned" || rawStatus === "completed" ? rawStatus : "all";
  const keyword = searchParams.get("q") ?? "";
  const deferredKeyword = useDeferredValue(keyword);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setStatusFilter = (next: StatusFilter) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === "all") p.delete("status");
      else p.set("status", next);
      return p;
    });
  };

  const setKeyword = (next: string) => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (!next) p.delete("q");
        else p.set("q", next);
        return p;
      },
      { replace: true },
    );
  };

  const [editingHandover, setEditingHandover] = useState<HandoverSummary | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<HandoverSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const today = useMemo(() => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date()), []);

  const loadAll = useCallback(async (): Promise<boolean> => {
    setError(null);
    try {
      const [hRes, locs, sRes] = await Promise.all([
        listHandovers(),
        listLocations(),
        listHandoverSigners(),
      ]);
      setHandovers(hRes.data ?? []);
      setLocations(locs ?? []);
      setSignerOptions(sRes.data ?? []);
      return true;
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = deferredKeyword.trim().toLowerCase();
    return handovers.filter((h) => {
      if (statusFilter !== "all" && h.status !== statusFilter) return false;
      if (!q) return true;
      const locText = (h.locations ?? []).map((l) => `${l.name} ${l.drawing_code ?? ""}`).join(" ");
      const assigneeText = (h.assignees ?? []).join(" ");
      return `${h.name} ${locText} ${assigneeText}`.toLowerCase().includes(q);
    });
  }, [handovers, statusFilter, deferredKeyword]);

  const plannedCount = useMemo(
    () => handovers.filter((h) => h.status === "planned").length,
    [handovers],
  );
  const completedCount = useMemo(
    () => handovers.filter((h) => h.status === "completed").length,
    [handovers],
  );

  const executeCancel = async (h: HandoverSummary) => {
    setBusy(true);
    setError(null);
    try {
      await deleteHandover(h.id);
      await loadAll();
      setToast(`已取消點交批次「${h.name}」`);
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] text-ink">點交批次</h1>
          <span className="text-[13px] text-ink-muted font-mono-num">
            共 {handovers.length} 批（預定中 {plannedCount} · 已完成 {completedCount}）
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={loadAll} className="min-h-10 whitespace-nowrap" />
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold whitespace-nowrap transition-[background-color,transform] active:scale-[0.98] apple-ease"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0">add</span>
            <span>新增點交批次</span>
          </button>
        </div>
      </div>

      <AlertToast
        open={Boolean(toast)}
        title="操作完成"
        message={toast ?? ""}
        tone="success"
        position="top-right"
        onClose={() => setToast(null)}
      />
      <AlertToast
        open={Boolean(error)}
        title="操作失敗"
        message={error ?? ""}
        tone="error"
        position="top-right"
        onClose={() => setError(null)}
      />

      <div className="bg-surface border border-border/80 rounded-3xl p-3.5 apple-shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 flex-wrap bg-surface-muted p-1 rounded-2xl">
          {([
            { id: "all", label: `全部 (${handovers.length})` },
            { id: "planned", label: `預定中 (${plannedCount})` },
            { id: "completed", label: `已完成 (${completedCount})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs transition-[background-color,color,transform] apple-ease font-mono-num ${
                statusFilter === tab.id
                  ? "bg-surface text-ink font-semibold apple-shadow-card"
                  : "text-ink-muted font-medium hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <span className="material-symbols-outlined text-[18px] text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜尋批次名稱、區域、簽署人…"
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-border bg-canvas text-base md:text-xs text-ink focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-surface border border-border/80 rounded-3xl p-8 apple-shadow-card text-center text-sm text-ink-muted">
          載入中...
        </div>
      ) : error && handovers.length === 0 ? (
        <div className="bg-surface border border-danger/30 rounded-3xl p-8 apple-shadow-card text-center space-y-3">
          <div className="text-sm font-medium text-danger">載入點交批次失敗：{error}</div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-4 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink"
          >
            重新載入
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-surface border border-border/80 rounded-3xl p-10 apple-shadow-card text-center space-y-2">
          <span className="material-symbols-outlined text-[36px] text-ink-muted">inventory_2</span>
          <div className="text-sm font-medium text-ink">
            {handovers.length === 0 ? "尚無點交批次" : "找不到符合條件的點交批次"}
          </div>
          {handovers.length === 0 && (
            <p className="text-xs text-ink-muted">點擊右上角「新增點交批次」建立第一批點交。</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((h) => {
            const isCompleted = h.status === "completed";
            const planned = h.planned_date ? String(h.planned_date).slice(0, 10) : "未設定";
            return (
              <EntityCard
                key={h.id}
                layout="inline"
                className="p-4 sm:p-5"
                titleSlot={
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-base text-ink">{h.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        isCompleted ? "bg-success-bg text-success" : "bg-primary-light text-primary"
                      }`}
                    >
                      {isCompleted ? "已完成" : "預定中"}
                    </span>
                    {h.locations && h.locations.length > 0 ? (
                      h.locations.map((loc) => (
                        <span
                          key={loc.id}
                          className="px-2 py-0.5 rounded-full bg-surface-muted border border-border text-xs text-ink-muted"
                        >
                          {loc.name}
                        </span>
                      ))
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-surface-muted text-xs text-ink-muted">
                        未指定區域
                      </span>
                    )}
                  </div>
                }
                metaSlot={
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted font-mono-num">
                    <span>預定日：{planned}</span>
                    {h.handover_date && (
                      <span className="text-success">
                        實際點交：{String(h.handover_date).slice(0, 10)}
                      </span>
                    )}
                    <span>{h.total_cases} 件案件</span>
                    <span>
                      準備度 {h.readiness_pct}%（{h.ready_cases}/{h.total_cases}）
                    </span>
                    <span>
                      通過 {h.passed_cases} ／ 未過 {h.failed_cases}
                    </span>
                    {h.assignees?.length > 0 && (
                      <span>簽署人：{h.assignees.join("、")}</span>
                    )}
                  </div>
                }
                actionSlot={
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={`/cases?handoverId=${encodeURIComponent(h.id)}`}
                      className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[16px]">assignment</span>
                      <span>檢視案件</span>
                    </Link>
                    {!isCompleted && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingHandover(h)}
                          className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink"
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setCancelTarget(h)}
                          className="h-9 px-3 rounded-xl border border-danger/30 text-danger text-xs font-medium hover:bg-danger-bg disabled:opacity-50"
                        >
                          取消批次
                        </button>
                      </>
                    )}
                  </div>
                }
              />
            );
          })}
        </div>
      )}

      <HandoverEditModal
        handover={editingHandover}
        allHandovers={handovers}
        locations={locations}
        signerOptions={signerOptions}
        onClose={() => setEditingHandover(null)}
        onError={(msg) => setError(msg)}
        onUpdated={async (msg) => {
          await loadAll();
          setToast(msg);
        }}
      />

      <HandoverCreateModal
        open={showCreate}
        locations={locations}
        today={today}
        onClose={() => setShowCreate(false)}
        onError={(msg) => setError(msg)}
        onCreated={async (msg) => {
          await loadAll();
          setToast(msg);
        }}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        title="確認取消點交批次"
        description={
          cancelTarget
            ? `確定要取消點交批次「${cancelTarget.name}」？（不會刪除案件本身）`
            : ""
        }
        confirmLabel="確認取消批次"
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          if (target) void executeCancel(target);
        }}
      />
    </div>
  );
}
