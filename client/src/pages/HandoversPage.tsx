import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  assignHandoverEngineers,
  deleteHandover,
  listHandoverSigners,
  listHandovers,
  listLocations,
  updateHandover,
} from "../api";
import { AlertToast } from "../components/AlertToast";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Dialog } from "../components/Dialog";
import { RefreshButton } from "../components/RefreshButton";
import { HandoverCreateModal } from "../components/handover/HandoverCreateModal";
import type { HandoverSigner, HandoverSummary, LocationItem } from "../types";

type StatusFilter = "all" | "planned" | "completed";

export default function HandoversPage() {
  const [handovers, setHandovers] = useState<HandoverSummary[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [signerOptions, setSignerOptions] = useState<HandoverSigner[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingHandover, setEditingHandover] = useState<HandoverSummary | null>(null);
  const [editName, setEditName] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editSigners, setEditSigners] = useState<string[]>([]);
  const [signerDropdownOpen, setSignerDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    { kind: "edit" | "cancel"; handover: HandoverSummary } | null
  >(null);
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

  useEffect(() => {
    if (!signerDropdownOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSignerDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [signerDropdownOpen]);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return handovers.filter((h) => {
      if (statusFilter !== "all" && h.status !== statusFilter) return false;
      if (!q) return true;
      const locText = (h.locations ?? []).map((l) => `${l.name} ${l.drawing_code ?? ""}`).join(" ");
      const assigneeText = (h.assignees ?? []).join(" ");
      return `${h.name} ${locText} ${assigneeText}`.toLowerCase().includes(q);
    });
  }, [handovers, statusFilter, keyword]);

  const plannedCount = useMemo(
    () => handovers.filter((h) => h.status === "planned").length,
    [handovers],
  );
  const completedCount = useMemo(
    () => handovers.filter((h) => h.status === "completed").length,
    [handovers],
  );

  const isEditDirty = useMemo(() => {
    if (!editingHandover) return false;
    const origDate = editingHandover.planned_date ? String(editingHandover.planned_date).slice(0, 10) : "";
    const origSigners = [...(editingHandover.assignees ?? [])].sort().join("\0");
    const nextSigners = [...editSigners].sort().join("\0");
    return editName.trim() !== editingHandover.name.trim() || editDate !== origDate || nextSigners !== origSigners;
  }, [editingHandover, editName, editDate, editSigners]);

  const closeEditDialog = () => {
    setEditingHandover(null);
    setSignerDropdownOpen(false);
  };

  const executeEdit = async (h: HandoverSummary) => {
    setBusy(true);
    setError(null);
    try {
      await Promise.all([
        updateHandover(h.id, {
          name: editName.trim(),
          planned_date: editDate || null,
        }),
        assignHandoverEngineers(h.id, editSigners),
      ]);
      closeEditDialog();
      await loadAll();
      setToast(`已更新點交批次「${editName.trim()}」`);
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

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

  const startEdit = (h: HandoverSummary) => {
    setEditingHandover(h);
    setSignerDropdownOpen(false);
    setEditName(h.name);
    setEditDate(h.planned_date ? String(h.planned_date).slice(0, 10) : "");
    setEditSigners(h.assignees ?? []);
    setConfirmAction(null);
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[22px] leading-[30px] font-bold text-ink">點交批次</h1>
          <span className="text-[13px] text-ink-muted font-mono-num">
            共 {handovers.length} 批（預定中 {plannedCount} · 已完成 {completedCount}）
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={loadAll} className="min-h-10 whitespace-nowrap" />
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold whitespace-nowrap transition-colors"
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

      <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {([
            { id: "all", label: `全部 (${handovers.length})` },
            { id: "planned", label: `預定中 (${plannedCount})` },
            { id: "completed", label: `已完成 (${completedCount})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === tab.id
                  ? "bg-primary-light text-primary"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink"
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
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border bg-canvas text-xs text-ink focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-surface border border-border rounded-xl p-8 text-center text-sm text-ink-muted">
          載入中...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-surface border border-border rounded-xl p-10 text-center space-y-2">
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
              <div
                key={h.id}
                className="rounded-xl border border-border bg-surface p-4 sm:p-5 shadow-sm"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-base text-ink">{h.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          isCompleted ? "bg-success-bg text-success" : "bg-primary-light text-primary"
                        }`}
                      >
                        {isCompleted ? "已完成" : "預定中"}
                      </span>
                      {h.locations && h.locations.length > 0 ? (
                        h.locations.map((loc) => (
                          <span
                            key={loc.id}
                            className="px-2 py-0.5 rounded-full bg-surface-muted border border-border text-[11px] text-ink-muted"
                          >
                            {loc.name}
                          </span>
                        ))
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-surface-muted text-[11px] text-ink-muted">
                          未指定區域
                        </span>
                      )}
                    </div>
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
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={`/cases?handoverId=${encodeURIComponent(h.id)}`}
                      className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[16px]">assignment</span>
                      <span>檢視案件</span>
                    </Link>
                    {!isCompleted && (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(h)}
                          className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink"
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmAction({ kind: "cancel", handover: h })}
                          className="h-9 px-3 rounded-lg border border-danger/30 text-danger text-xs font-medium hover:bg-danger-bg disabled:opacity-50"
                        >
                          取消批次
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={editingHandover !== null}
        onClose={closeEditDialog}
        ariaLabel="編輯點交批次"
        panelClassName="w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base sm:text-lg font-bold text-ink">編輯點交批次</h3>
          <button
            type="button"
            onClick={closeEditDialog}
            aria-label="關閉"
            className="p-1 rounded-lg hover:bg-surface-muted text-ink-muted"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">批次名稱</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">預計點交時間</label>
            <input
              type="date"
              value={editDate}
              onChange={(e) => setEditDate(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num cursor-pointer transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>
          <div ref={dropdownRef} className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-ink">點交簽署人（可複選）</label>
              <span className="text-[11px] text-ink-muted">
                {editSigners.length === 0 ? "未指定" : `已選 ${editSigners.length} 位`}
              </span>
            </div>
            <button
              type="button"
              aria-label="點交簽署人"
              aria-expanded={signerDropdownOpen}
              onClick={() => setSignerDropdownOpen((v) => !v)}
              className="h-10 w-full px-3 rounded-lg border border-border bg-surface text-sm text-ink flex items-center justify-between gap-2 transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
            >
              <span className={`truncate ${editSigners.length === 0 ? "text-ink-muted" : "text-ink"}`}>
                {editSigners.length > 0 ? editSigners.join("、") : "未指定"}
              </span>
              <span
                className={`material-symbols-outlined text-[18px] text-ink-muted shrink-0 transition-transform duration-200 ${
                  signerDropdownOpen ? "rotate-180" : ""
                }`}
              >
                expand_more
              </span>
            </button>
            {signerDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1 z-30 max-h-56 overflow-y-auto rounded-xl border border-border bg-white shadow-lg p-1.5 space-y-0.5">
                {(() => {
                  const optionMap = new Map<string, string>();
                  for (const s of signerOptions) {
                    const name = s.name ?? "未命名";
                    const label = s.title ? `${name}（${s.title}）` : name;
                    if (!optionMap.has(name)) optionMap.set(name, label);
                  }
                  for (const existing of editSigners) {
                    if (existing && !optionMap.has(existing)) optionMap.set(existing, existing);
                  }
                  const items = Array.from(optionMap.entries());
                  if (items.length === 0) {
                    return <div className="text-xs text-ink-muted px-2.5 py-2">尚無可選簽署人</div>;
                  }
                  return items.map(([val, label]) => {
                    const selected = editSigners.includes(val);
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          setEditSigners((prev) =>
                            prev.includes(val)
                              ? prev.filter((item) => item !== val)
                              : [...prev, val],
                          )
                        }
                        className={`w-full px-2.5 py-2 rounded-lg text-xs text-left flex items-center gap-2 transition-colors ${
                          selected
                            ? "bg-primary-light/70 text-primary font-semibold"
                            : "text-ink hover:bg-surface-muted"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px] shrink-0">
                          {selected ? "check_box" : "check_box_outline_blank"}
                        </span>
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={closeEditDialog}
            className="h-9 px-3.5 rounded-lg border border-border text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy || !editName.trim() || !editingHandover || !isEditDirty}
            onClick={() => {
              if (!editingHandover) return;
              setConfirmAction({ kind: "edit", handover: editingHandover });
            }}
            className="h-9 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            儲存變更
          </button>
        </div>
      </Dialog>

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
        open={confirmAction !== null}
        title={confirmAction?.kind === "cancel" ? "確認取消點交批次" : "確認更新點交批次"}
        description={
          confirmAction?.kind === "cancel"
            ? `確定要取消點交批次「${confirmAction.handover.name}」？（不會刪除案件本身）`
            : `確定要儲存點交批次「${editName.trim()}」的變更嗎？`
        }
        confirmLabel={confirmAction?.kind === "cancel" ? "確認取消批次" : "確認儲存"}
        danger={confirmAction?.kind === "cancel"}
        onCancel={() => {
          const kind = confirmAction?.kind;
          setConfirmAction(null);
          if (kind === "edit") closeEditDialog();
        }}
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (!action) return;
          if (action.kind === "cancel") void executeCancel(action.handover);
          else void executeEdit(action.handover);
        }}
      />
    </div>
  );
}
