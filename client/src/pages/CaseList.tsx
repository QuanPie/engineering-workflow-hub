import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addHandoverCases, createHandover, getHandoverCandidates, listCases, listHandovers, listLocations, removeHandoverCase } from "../api";
import type { Case, HandoverSummary, LocationItem, HandoverCandidate } from "../types";
import { HandoverBatchBanner } from "../components/handover/HandoverBatchBanner";
import { HandoverResultModal } from "../components/handover/HandoverResultModal";
import { HandoverManagerModal } from "../components/handover/HandoverBatchModals";
import { StitchSelect } from "../components/StitchSelect";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";

const STATUS_META: Record<string, { label: string; icon: string; badge: string }> = {
  pending_triage: {
    label: "待確認",
    icon: "hourglass_top",
    badge: "bg-surface-muted text-ink-muted border border-border",
  },
  new: {
    label: "新建立",
    icon: "fiber_new",
    badge: "bg-primary-light text-primary",
  },
  returned_triage: {
    label: "已退回補件",
    icon: "undo",
    badge: "bg-warning-bg text-warning",
  },
  processing: {
    label: "處理中",
    icon: "engineering",
    badge: "bg-warning-bg text-warning",
  },
  submitted: {
    label: "待內部驗證",
    icon: "verified",
    badge: "bg-primary-light text-primary font-semibold",
  },
  internally_closed: {
    label: "內部結案",
    icon: "check_circle",
    badge: "bg-success-bg text-success",
  },
  externally_closed: {
    label: "外部結案",
    icon: "task_alt",
    badge: "bg-success-bg text-success font-semibold",
  },
  merged: {
    label: "已合併",
    icon: "merge",
    badge: "bg-surface-muted text-ink-muted",
  },
  voided: {
    label: "已作廢",
    icon: "cancel",
    badge: "bg-surface-muted text-ink-muted line-through",
  },
};

const PAGE_SIZE = 25;
const UNASSIGNED_CONTRACTOR = "__unassigned__";

export default function CaseList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [cases, setCases] = useState<Case[]>([]);
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [tab, setTab] = useState(searchParams.get("tab") ?? "");
  const [keyword, setKeyword] = useState(searchParams.get("q") ?? "");
  const [trade, setTrade] = useState("");
  const [symptom, setSymptom] = useState("");
  const [contractor, setContractor] = useState(searchParams.get("contractor") ?? "");
  const [priority, setPriority] = useState("");
  const [engineer, setEngineer] = useState("");
  const [emergencyOnly, setEmergencyOnly] = useState(searchParams.get("emergency") === "1");
  const [overdueOnly, setOverdueOnly] = useState(searchParams.get("tab") === "overdue");
  const [blockedOnly, setBlockedOnly] = useState(searchParams.get("blocked") === "1");
  const [unclassifiedOnly, setUnclassifiedOnly] = useState(false);
  const [hideExternallyClosed, setHideExternallyClosed] = useState(
    () => searchParams.get("status") !== "externally_closed",
  );
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handovers, setHandovers] = useState<HandoverSummary[]>([]);
  const [handoverId, setHandoverId] = useState(searchParams.get("handoverId") ?? "");
  const [showHandoverManager, setShowHandoverManager] = useState(false);
  const [resultHandoverId, setResultHandoverId] = useState<string | null>(null);
  const [showAddToHandover, setShowAddToHandover] = useState(false);
  const [showRemoveFromHandover, setShowRemoveFromHandover] = useState(false);
  const [targetHandoverId, setTargetHandoverId] = useState("");
  const [addingToHandover, setAddingToHandover] = useState(false);
  const [showCreateHandover, setShowCreateHandover] = useState(false);
  const [newHandoverName, setNewHandoverName] = useState("");
  const [newHandoverDate, setNewHandoverDate] = useState("");
  const [confirmingHandover, setConfirmingHandover] = useState(false);
  const [creatingHandover, setCreatingHandover] = useState(false);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<HandoverCandidate[]>([]);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);

  useEffect(() => {
    setStatus(searchParams.get("status") ?? "");
    const ho = searchParams.get("handoverId");
    if (ho !== null) setHandoverId(ho);
    setTab(searchParams.get("tab") ?? "");
    setKeyword(searchParams.get("q") ?? "");
    setContractor(searchParams.get("contractor") ?? "");
    setEmergencyOnly(searchParams.get("emergency") === "1");
    setOverdueOnly(searchParams.get("tab") === "overdue");
    setBlockedOnly(searchParams.get("blocked") === "1");
  }, [searchParams]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 30000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (status) params.status = status;
    if (tab && tab !== "overdue") params.tab = tab;
    if (emergencyOnly) params.emergency = "1";
    listCases(params)
      .then((r) => setCases(r.data ?? []))
      .catch((e) => setError(String((e as Error)?.message ?? e)));
  }, [status, tab, emergencyOnly]);

  useEffect(() => {
    listHandovers()
      .then((r) => setHandovers(r.data ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!showCreateHandover) return;
    listLocations().then((r) => setLocations(r ?? [])).catch((e) => setError(String(e?.message ?? e)));
  }, [showCreateHandover]);
  useEffect(() => {
    if (!showCreateHandover || selectedLocationIds.length === 0) { setCandidates([]); setSelectedCandidateIds([]); return; }
    setCandidateLoading(true);
    getHandoverCandidates(selectedLocationIds).then((r) => { setCandidates(r.data); setSelectedCandidateIds(r.data.map((c) => c.case_id)); })
      .catch((e) => { setCandidates([]); setError(String(e?.message ?? e)); }).finally(() => setCandidateLoading(false));
  }, [showCreateHandover, selectedLocationIds]);

  const today = new Date().toISOString().slice(0, 10);

  const unclassifiedCount = useMemo(
    () => cases.filter((c) => !c.trade_id && !c.symptom_id && c.status !== "merged" && c.status !== "voided").length,
    [cases],
  );

  const engineerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of cases) {
      if (c.responsible_engineer_id) set.add(c.responsible_engineer_id);
    }
    return Array.from(set).sort();
  }, [cases]);

  const { contractorOptions, hasUnassignedContractor } = useMemo(() => {
    const set = new Set<string>();
    let hasUnassigned = false;
    for (const c of cases) {
      const val = c.contractor_party_id?.trim();
      if (val) set.add(val);
      else hasUnassigned = true;
    }
    return {
      contractorOptions: Array.from(set).sort((a, b) => a.localeCompare(b, "zh-Hant")),
      hasUnassignedContractor: hasUnassigned,
    };
  }, [cases]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (status) count++;
    if (trade) count++;
    if (symptom) count++;
    if (contractor) count++;
    if (priority) count++;
    if (engineer) count++;
    if (emergencyOnly) count++;
    if (overdueOnly) count++;
    if (blockedOnly) count++;
    if (unclassifiedOnly) count++;
    if (handoverId) count++;
    if (hideExternallyClosed && status !== "externally_closed") count++;
    return count;
  }, [status, trade, symptom, contractor, priority, engineer, emergencyOnly, overdueOnly, blockedOnly, unclassifiedOnly, handoverId, hideExternallyClosed]);

  const filtered = useMemo(() => {
    let rows = cases;
    if (handoverId === "__any__") {
      rows = rows.filter((c) => (c.handover_ids ?? []).length > 0);
    } else if (handoverId) {
      rows = rows.filter((c) => (c.handover_ids ?? []).includes(handoverId));
    }
    if (keyword.trim()) {
      rows = rows.filter((c) =>
        matchesFuzzyQuery(keyword, [
          c.case_no,
          c.description,
          c.primary_location_name,
          c.primary_location_code,
          c.primary_location_aliases,
          c.location_detail,
          c.contractor_party_id,
        ])
      );
    }
    if (trade) rows = rows.filter((c) => c.trade_id === trade);
    if (symptom) rows = rows.filter((c) => c.symptom_id === symptom);
    if (contractor) {
      if (contractor === UNASSIGNED_CONTRACTOR) {
        rows = rows.filter((c) => !c.contractor_party_id?.trim());
      } else {
        rows = rows.filter((c) => c.contractor_party_id?.trim() === contractor);
      }
    }
    if (priority) {
      rows = rows.filter(
        (c) =>
          c.priority === priority ||
          (priority === "急" && c.priority === "urgent") ||
          (priority === "一般" && c.priority === "general") ||
          (priority === "低" && c.priority === "low"),
      );
    }
    if (engineer) rows = rows.filter((c) => c.responsible_engineer_id === engineer);
    if (emergencyOnly) rows = rows.filter((c) => c.is_emergency === 1 || c.priority === "急" || c.priority === "urgent");
    if (overdueOnly) {
      rows = rows.filter(
        (c) =>
          c.due_date &&
          String(c.due_date).slice(0, 10) < today &&
          c.status !== "externally_closed" &&
          c.status !== "merged" &&
          c.status !== "voided",
      );
    }
    if (blockedOnly) rows = rows.filter((c) => (c.active_blocker_count ?? 0) > 0);
    if (unclassifiedOnly) rows = rows.filter((c) => !c.trade_id && !c.symptom_id);
    if (hideExternallyClosed && status !== "externally_closed" && !handoverId) {
      rows = rows.filter((c) => c.status !== "externally_closed");
    }
    return rows;
  }, [cases, keyword, trade, symptom, contractor, priority, engineer, emergencyOnly, overdueOnly, blockedOnly, unclassifiedOnly, handoverId, hideExternallyClosed, status, today]);

  useEffect(() => {
    setPage(1);
  }, [keyword, status, trade, symptom, contractor, priority, engineer, emergencyOnly, overdueOnly, blockedOnly, unclassifiedOnly, handoverId, hideExternallyClosed]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const clearFilters = () => {
    setStatus("");
    setTab("");
    setKeyword("");
    setTrade("");
    setSymptom("");
    setContractor("");
    setHandoverId("");
    setPriority("");
    setEngineer("");
    setEmergencyOnly(false);
    setOverdueOnly(false);
    setBlockedOnly(false);
    setUnclassifiedOnly(false);
    setHideExternallyClosed(true);
    setSearchParams({});
  };

  const toggleSelectAll = () => {
    const pageIds = paged.map((c) => c.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    const next = new Set(selectedIds);
    if (allSelected) {
      pageIds.forEach((id) => next.delete(id));
    } else {
      pageIds.forEach((id) => next.add(id));
    }
    setSelectedIds(next);
  };

  const toggleRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const startIdx = filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(page * PAGE_SIZE, filtered.length);

  return (
    <div className="space-y-4 pb-24">
      {/* Page Title & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[22px] leading-[30px] font-bold text-ink">Case 清單</h1>
          <span className="text-[13px] text-ink-muted font-mono-num">
            共 {filtered.length} 筆案件（顯示 {startIdx}–{endIdx} 筆）
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHandoverManager(true)}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">inventory_2</span>
            <span>編輯點交批次</span>
          </button>
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            <span>快速回報</span>
          </Link>
        </div>
      </div>

      {/* Floating Borderless Translucent Toast */}
      {toast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 max-w-sm bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">check_circle</span>
            <span className="truncate">{toast}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
            aria-label="關閉"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-lg px-4 py-2.5 text-sm">
          載入失敗：{error}
        </div>
      )}

      {/* 1. Collapsible Filter Bar (Stitch D2 — Collapsed by Default) */}
      <section className="bg-surface border border-border rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
            <span className="material-symbols-outlined text-[18px] text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋案號、區域、描述或承攬商..."
              className="h-10 pl-9 pr-8 rounded-lg border border-border bg-surface text-sm text-ink w-full placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword("")}
                aria-label="清除搜尋"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-ink-muted hover:text-ink"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>

          {/* Right Controls: Filter Toggle + Quick Reset */}
          <div className="flex items-center gap-2 shrink-0">
            {activeFilterCount > 0 && !filtersOpen && (
              <button
                type="button"
                onClick={clearFilters}
                className="h-10 px-3 rounded-lg border border-border bg-surface text-ink-muted hover:text-ink hover:bg-surface-muted text-xs font-medium flex items-center gap-1 transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                <span>重設篩選</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`h-10 px-3.5 rounded-lg border text-sm font-medium flex items-center gap-1.5 transition-colors ${
                filtersOpen || activeFilterCount > 0
                  ? "border-primary bg-primary-light/60 text-primary font-semibold"
                  : "border-border bg-surface text-ink hover:bg-surface-muted"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">tune</span>
              <span>篩選</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-white text-[11px] font-semibold font-mono-num">
                  {activeFilterCount}
                </span>
              )}
              <span className="material-symbols-outlined text-[18px]">
                {filtersOpen ? "expand_less" : "expand_more"}
              </span>
            </button>
          </div>
        </div>

        {/* Collapsible Filter Drawer */}
        {filtersOpen && (
          <div className="pt-3 border-t border-border space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
              <StitchSelect
                ariaLabel="狀態"
                prefix="狀態"
                value={status}
                onChange={setStatus}
                options={[
                  { value: "", label: "全部" },
                  ...Object.entries(STATUS_META).map(([k, v]) => ({ value: k, label: v.label })),
                ]}
              />

              <StitchSelect
                ariaLabel="工種"
                prefix="工種"
                value={trade}
                onChange={setTrade}
                options={[
                  { value: "", label: "全部" },
                  ...["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"].map((t) => ({
                    value: t,
                    label: t,
                  })),
                ]}
              />

              <StitchSelect
                ariaLabel="現象"
                prefix="現象"
                value={symptom}
                onChange={setSymptom}
                options={[
                  { value: "", label: "全部" },
                  ...["漏水", "功能異常", "破損", "收尾整理不良", "未施作／遺漏", "其他"].map((s) => ({
                    value: s,
                    label: s,
                  })),
                ]}
              />

              <StitchSelect
                ariaLabel="承攬商"
                prefix="承攬商"
                value={contractor}
                onChange={setContractor}
                options={[
                  { value: "", label: "全部" },
                  ...contractorOptions.map((item) => ({ value: item, label: item })),
                  ...(hasUnassignedContractor ? [{ value: UNASSIGNED_CONTRACTOR, label: "未指定承攬商" }] : []),
                ]}
              />

              <StitchSelect
                ariaLabel="優先級"
                prefix="優先級"
                value={priority}
                onChange={setPriority}
                options={[
                  { value: "", label: "全部" },
                  { value: "急", label: "急" },
                  { value: "一般", label: "一般" },
                  { value: "低", label: "低" },
                ]}
              />

              <StitchSelect
                ariaLabel="負責工程師"
                prefix="工程師"
                value={engineer}
                onChange={setEngineer}
                options={[
                  { value: "", label: "全部" },
                  ...engineerOptions.map((eng) => ({ value: eng, label: eng })),
                ]}
              />

              <StitchSelect
                ariaLabel="點交批次"
                prefix="點交批次"
                value={handoverId}
                onChange={setHandoverId}
                options={[
                  { value: "", label: "全部" },
                  { value: "__any__", label: "所有點交批次" },
                  ...handovers.map((h) => ({
                    value: h.id,
                    label: `${h.name}${h.planned_date ? ` (${String(h.planned_date).slice(0, 10)})` : ""}`,
                  })),
                ]}
              />
            </div>

            {/* Toggle Chips & Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-ink-muted mr-1">快速篩選：</span>
                <button
                  type="button"
                  onClick={() => setEmergencyOnly((v) => !v)}
                  className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    emergencyOnly
                      ? "bg-primary-light border-primary text-primary font-semibold"
                      : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-danger">flag</span>
                  <span>僅緊急</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOverdueOnly((v) => !v)}
                  className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    overdueOnly
                      ? "bg-primary-light border-primary text-primary font-semibold"
                      : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-danger">schedule</span>
                  <span>僅逾期</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBlockedOnly((v) => !v)}
                  className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    blockedOnly
                      ? "bg-primary-light border-primary text-primary font-semibold"
                      : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-warning">block</span>
                  <span>僅卡關中</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUnclassifiedOnly((v) => !v)}
                  className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    unclassifiedOnly
                      ? "bg-primary-light border-primary text-primary font-semibold"
                      : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-ink-muted">category</span>
                  <span>僅未分類</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHideExternallyClosed((v) => !v)}
                  className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    hideExternallyClosed
                      ? "bg-primary-light border-primary text-primary font-semibold"
                      : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] text-ink-muted">visibility_off</span>
                  <span>隱藏外部結案</span>
                </button>
              </div>

              <button
                type="button"
                onClick={clearFilters}
                className="h-8 px-3 rounded-lg border border-primary bg-surface text-primary hover:bg-primary-light/50 text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                <span>重設篩選</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Dismissible Info Banner */}
      {!bannerDismissed && unclassifiedCount > 0 && (
        <div className="bg-warning-bg/60 border-l-4 border-warning rounded-r-lg px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[20px] text-warning shrink-0">info</span>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-sm font-bold font-mono-num text-warning">未分類 {unclassifiedCount} 件</span>
              <span className="text-xs text-ink-muted">
                目前有 {unclassifiedCount} 件案件尚未完成工種與原因歸類，可開啟篩選點選「僅未分類」快速檢視。
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label="關閉提示"
            onClick={() => setBannerDismissed(true)}
            className="p-1 rounded-lg text-warning hover:bg-warning-bg transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
      )}

      {/* 3. High-Density Scannable Data Table (Stitch D2) */}
      {/* 選定點交批次摘要橫幅 */}
      {handoverId && handovers.find((h) => h.id === handoverId) && (
        <HandoverBatchBanner
          handover={handovers.find((h) => h.id === handoverId)!}
          onEdit={() => setShowHandoverManager(true)}
          onRecordResult={() => setResultHandoverId(handoverId)}
          onClear={() => {
            setHandoverId("");
            const next = new URLSearchParams(searchParams);
            next.delete("handoverId");
            setSearchParams(next);
          }}
        />
      )}

      <section className="bg-surface border border-border rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-surface-muted/70 border-b border-border text-xs font-semibold text-ink-muted">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={paged.length > 0 && paged.every((c) => selectedIds.has(c.id))}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3 whitespace-nowrap">案號</th>
                <th className="py-3 px-3 whitespace-nowrap">主要區域</th>
                <th className="py-3 px-3 min-w-[220px]">描述</th>
                <th className="py-3 px-3 whitespace-nowrap">狀態</th>
                <th className="py-3 px-3 whitespace-nowrap">工種</th>
                <th className="py-3 px-3 whitespace-nowrap">承攬商</th>
                <th className="py-3 px-3 whitespace-nowrap">優先級</th>
                <th className="py-3 px-3 whitespace-nowrap">負責工程師</th>
                <th className="py-3 px-3 whitespace-nowrap">預計改善日</th>
                <th className="py-3 px-3 whitespace-nowrap">點交批次</th>
                <th className="py-3 pl-3 pr-4 whitespace-nowrap min-w-[80px]">可見範圍</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paged.map((c) => {
                const isSelected = selectedIds.has(c.id);
                const statusInfo = STATUS_META[c.status] ?? {
                  label: c.status,
                  icon: "circle",
                  badge: "bg-surface-muted text-ink-muted",
                };
                const isOverdue =
                  c.due_date &&
                  String(c.due_date).slice(0, 10) < today &&
                  c.status !== "externally_closed" &&
                  c.status !== "merged" &&
                  c.status !== "voided";
                const dueDateStr = c.due_date ? String(c.due_date).slice(0, 10) : null;
                const initDueStr = c.initial_due_date ? String(c.initial_due_date).slice(0, 10) : null;
                return (
                  <tr
                    key={c.id}
                    className={`transition-colors ${
                      isSelected ? "bg-primary-light/25" : "hover:bg-surface-muted/40"
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(c.id)}
                        className="w-4 h-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        {c.is_emergency ? (
                          <span className="material-symbols-outlined text-[16px] text-danger" title="緊急">
                            flag
                          </span>
                        ) : null}
                        <Link className="text-primary font-semibold hover:underline" to={`/cases/${c.id}`}>
                          {c.case_no}
                        </Link>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-ink-muted whitespace-nowrap max-w-[140px] truncate" title={c.primary_location_name ?? ""}>
                      {c.primary_location_name ?? "—"}
                    </td>
                    <td className="py-3 px-3 max-w-[280px] truncate text-ink" title={c.description}>
                      {c.description}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium ${statusInfo.badge}`}
                      >
                        <span className="material-symbols-outlined text-[14px]">{statusInfo.icon}</span>
                        <span>{statusInfo.label}</span>
                      </span>
                      {(c.active_blocker_count ?? 0) > 0 && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs bg-warning-bg text-warning font-medium">
                          <span className="material-symbols-outlined text-[13px]">block</span>
                          <span>卡關中</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-ink-muted whitespace-nowrap">{c.trade_id ?? "—"}</td>
                    <td
                      className="py-3 px-3 text-ink-muted whitespace-nowrap max-w-[130px] truncate"
                      title={c.contractor_party_id ?? "未指定"}
                    >
                      {c.contractor_party_id?.trim() || "—"}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {c.priority === "general" ? "一般" : c.priority === "urgent" ? "急" : c.priority === "low" ? "低" : c.priority}
                    </td>
                    <td
                      className="py-3 px-3 max-w-[100px] truncate whitespace-nowrap text-ink-muted"
                      title={c.responsible_engineer_id ?? "未指派"}
                    >
                      {c.responsible_engineer_id ?? "未指派"}
                    </td>
                    <td className="py-3 px-3 font-mono-num whitespace-nowrap">
                      <div className={isOverdue ? "text-danger font-semibold" : "text-ink-muted"}>
                        {dueDateStr ?? "—"}
                      </div>
                      {initDueStr && dueDateStr && initDueStr !== dueDateStr && (
                        <div className="text-[11px] text-ink-muted/80">最初 {initDueStr.slice(5)}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-ink-muted whitespace-nowrap">
                      {(c as any).handover_names?.length > 0 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-surface-muted text-ink font-medium">
                          {(c as any).handover_names.join("、")}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-xs whitespace-nowrap min-w-[80px]">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          c.visibility === "shared" ? "text-primary" : "text-ink-muted"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {c.visibility === "shared" ? "share" : "lock"}
                        </span>
                        <span>{c.visibility === "shared" ? "共享" : "內部"}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-sm text-ink-muted">
                    沒有符合條件的 Case
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-border flex items-center justify-between text-xs text-ink-muted">
            <span className="font-mono-num">
              第 {page} / {totalPages} 頁
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted disabled:opacity-40 transition-colors"
              >
                上一頁
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted disabled:opacity-40 transition-colors"
              >
                下一頁
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Floating Batch Action Bar (Stitch D2) */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-[72px] md:bottom-0 left-0 md:left-64 right-0 bg-surface border-t border-border shadow-lg px-6 py-3 flex flex-wrap items-center justify-between gap-3 z-30">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full bg-primary text-white text-xs font-semibold font-mono-num">
              {selectedIds.size}
            </span>
            <span className="text-sm font-semibold text-ink font-mono-num">
              已選取 {selectedIds.size} 筆
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTargetHandoverId("");
                setShowAddToHandover(true);
              }}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors"
            >
              加入點交批次
            </button>
            {handoverId && handovers.find((h) => h.id === handoverId)?.status === "planned" && (
              <button
                type="button"
                disabled={addingToHandover}
                onClick={() => setShowRemoveFromHandover(true)}
                className="px-4 py-2 rounded-lg border border-danger/40 text-danger hover:bg-danger-bg text-xs font-semibold transition-colors disabled:opacity-50"
              >
                移出此批次
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-2 rounded-lg border border-border text-xs text-ink hover:bg-surface-muted transition-colors"
            >
              取消選取
            </button>
          </div>
        </div>
      )}
      {/* 加入點交批次彈窗 */}
      {showAddToHandover && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowAddToHandover(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">加入點交批次（已選 {selectedIds.size} 筆）</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">選擇點交批次</label>
                {(() => {
                  const selectedCases = cases.filter((c) => selectedIds.has(c.id));
                  const plannedIds = new Set(handovers.filter((h) => h.status === "planned").map((h) => h.id));
                  const allAlreadyInPlanned =
                    selectedCases.length > 0 &&
                    selectedCases.every((c) => (c.handover_ids ?? []).some((hid) => plannedIds.has(hid)));
                  const available = allAlreadyInPlanned
                    ? []
                    : handovers.filter((h) => h.status === "planned");
                  if (available.length === 0) {
                    return (
                      <div className="text-xs text-ink-muted py-2">
                        {plannedIds.size > 0
                          ? "所選案件皆已加入預定點交批次（同一案件不可同時屬於多個預定批次）。"
                          : "目前尚無預定中的點交批次，請先點擊右上角「編輯點交批次」新增。"}
                      </div>
                    );
                  }
                  return (
                    <StitchSelect
                      ariaLabel="選擇點交批次"
                      placeholder="請選擇點交批次"
                      value={targetHandoverId}
                      onChange={setTargetHandoverId}
                      options={available.map((h) => ({
                        value: h.id,
                        label: `${h.name}${h.planned_date ? ` (${String(h.planned_date).slice(0, 10)})` : ""}`,
                      }))}
                    />
                  );
                })()}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddToHandover(false)}
                  className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={addingToHandover || !targetHandoverId}
                  onClick={async () => {
                    setAddingToHandover(true);
                    setError(null);
                    try {
                      const ids = Array.from(selectedIds);
                      const addRes = await addHandoverCases(targetHandoverId, ids);
                      const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
                      setCases(casesRes.data ?? []);
                      setHandovers(handoversRes.data ?? []);
                      const targetName = handovers.find((h) => h.id === targetHandoverId)?.name ?? targetHandoverId;
                      setShowAddToHandover(false);
                      setSelectedIds(new Set());
                      const rejected = addRes.data.rejected ?? [];
                      if (rejected.length > 0) {
                        setToast(
                          `已加入 ${addRes.data.added} 筆至「${targetName}」，${rejected.length} 筆被略過（${rejected[0].reason}）`,
                        );
                      } else {
                        setToast(`已將 ${addRes.data.added} 筆案件加入「${targetName}」`);
                      }
                    } catch (e) {
                      setError(String((e as Error)?.message ?? e));
                    } finally {
                      setAddingToHandover(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
                >
                  {addingToHandover ? "加入中..." : "確認加入"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 新增點交批次彈窗（含名稱預設與防呆確認） */}
      {showCreateHandover && (() => {
        const defaultHandoverName = `${(newHandoverDate || today).replace(/-/g, "")}點交`;
        const resolvedHandoverName = newHandoverName.trim() || defaultHandoverName;
        return (
          <div
            className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setShowCreateHandover(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
            >
              <h3 className="text-lg font-bold text-ink">
                {confirmingHandover ? "確認建立點交批次" : "新增點交批次"}
              </h3>

              {!confirmingHandover ? (
                <div className="space-y-3 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">點交區域 *</label>
                    <select multiple value={selectedLocationIds} onChange={(e) => setSelectedLocationIds(Array.from(e.target.selectedOptions, (o) => o.value))} className="w-full min-h-24 p-2 rounded-lg border border-border bg-surface">
                      {locations.map((l) => <option key={l.id} value={l.id}>{l.name}{l.drawing_code ? `（${l.drawing_code}）` : ""}</option>)}
                    </select>
                    <p className="text-[11px] text-ink-muted">可按住 Ctrl／Command 多選區域；至少選一個。</p>
                  </div>
                  {selectedLocationIds.length > 0 && <div className="max-h-36 overflow-auto rounded-lg border border-border p-2 space-y-1">
                    <div className="text-xs font-semibold">候選案件 {candidateLoading ? "載入中…" : `(${candidates.length})`}</div>
                    {candidates.map((candidate) => <label key={candidate.case_id} className="flex gap-2 text-xs"><input type="checkbox" checked={selectedCandidateIds.includes(candidate.case_id)} onChange={(e) => setSelectedCandidateIds((ids) => e.target.checked ? [...ids, candidate.case_id] : ids.filter((id) => id !== candidate.case_id))}/><span>{candidate.case_no} · {candidate.location_name} · {candidate.description}</span></label>)}
                    {!candidateLoading && candidates.length === 0 && <p className="text-xs text-ink-muted">選取區域沒有可納入的案件。</p>}
                  </div>}
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      群組（點交批次）名稱
                    </label>
                    <input
                      type="text"
                      value={newHandoverName}
                      onChange={(e) => setNewHandoverName(e.target.value)}
                      placeholder={`留空預設為「${defaultHandoverName}」`}
                      className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      預計點交時間 *
                    </label>
                    <input
                      type="date"
                      required
                      value={newHandoverDate}
                      onChange={(e) => setNewHandoverDate(e.target.value)}
                      onClick={(e) => e.currentTarget.showPicker?.()}
                      className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num cursor-pointer transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateHandover(false)}
                      className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={!newHandoverDate || selectedLocationIds.length === 0 || candidateLoading}
                      onClick={() => setConfirmingHandover(true)}
                      className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
                    >
                      下一步
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-ink-muted">點交批次名稱</span>
                      {!newHandoverName.trim() && (
                        <span className="px-2 py-0.5 rounded bg-primary-light text-primary text-[11px] font-semibold">
                          自動帶入預設名稱
                        </span>
                      )}
                    </div>
                    <div className="text-base font-bold text-ink">{resolvedHandoverName}</div>
                    <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs">
                      <span className="text-ink-muted">預計點交時間</span>
                      <span className="font-mono-num font-semibold text-ink">
                        {newHandoverDate}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs gap-2"><span className="text-ink-muted shrink-0">區域</span><span>{selectedLocationIds.map((id) => locations.find((l) => l.id === id)?.name).filter(Boolean).join("、")}</span></div>
                    <div className="text-xs text-ink-muted">已選 {selectedCandidateIds.length} 件候選案件</div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={creatingHandover}
                      onClick={() => setConfirmingHandover(false)}
                      className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted disabled:opacity-50"
                    >
                      返回修改
                    </button>
                    <button
                      type="button"
                      disabled={creatingHandover}
                      onClick={async () => {
                        setCreatingHandover(true);
                        setError(null);
                        try {
                          const res = await createHandover({
                            name: resolvedHandoverName,
                            planned_date: newHandoverDate,
                            location_ids: selectedLocationIds,
                            case_ids: selectedCandidateIds,
                          });
                          const listRes = await listHandovers();
                          setHandovers(listRes.data ?? []);
                          setShowCreateHandover(false);
                          setSelectedLocationIds([]);
                          setToast(`已建立點交批次「${resolvedHandoverName}」`);
                        } catch (e) {
                          setError(String((e as Error)?.message ?? e));
                        } finally {
                          setCreatingHandover(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
                    >
                      {creatingHandover ? "建立中..." : "確認建立"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}
      {/* 移出點交批次防呆確認彈窗 */}
      {showRemoveFromHandover && handoverId && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowRemoveFromHandover(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-danger">確認移出點交批次</h3>
            <p className="text-sm text-ink">
              確定要將選取的 <span className="font-mono-num font-bold">{selectedIds.size}</span> 筆案件從「
              <span className="font-semibold">{handovers.find((h) => h.id === handoverId)?.name ?? handoverId}</span>
              」移出嗎？此操作將保留軟移除紀錄並寫入稽核軌跡。
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRemoveFromHandover(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="button"
                disabled={addingToHandover}
                onClick={async () => {
                  setAddingToHandover(true);
                  setError(null);
                  try {
                    const ids = Array.from(selectedIds);
                    await Promise.all(ids.map((cid) => removeHandoverCase(handoverId, cid)));
                    const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
                    setCases(casesRes.data ?? []);
                    setHandovers(handoversRes.data ?? []);
                    setSelectedIds(new Set());
                    setShowRemoveFromHandover(false);
                    setToast(`已從點交批次移出 ${ids.length} 件案件`);
                  } catch (err) {
                    setError(String((err as Error)?.message ?? err));
                  } finally {
                    setAddingToHandover(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-danger hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50"
              >
                {addingToHandover ? "移出中..." : "確認移出"}
              </button>
            </div>
          </div>
        </div>
      )}

      <HandoverResultModal
        handoverId={resultHandoverId}
        onClose={() => setResultHandoverId(null)}
        onSuccess={async (message) => {
          const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
          setCases(casesRes.data ?? []);
          setHandovers(handoversRes.data ?? []);
          setToast(message);
        }}
      />

      <HandoverManagerModal
        open={showHandoverManager}
        handovers={handovers}
        onClose={() => setShowHandoverManager(false)}
        onCreateClick={() => {
          setShowHandoverManager(false);
          setNewHandoverName("");
          setNewHandoverDate("");
          setConfirmingHandover(false);
          setShowCreateHandover(true);
        }}
        onUpdated={async (message) => {
          const [casesRes, handoversRes] = await Promise.all([listCases(), listHandovers()]);
          setCases(casesRes.data ?? []);
          setHandovers(handoversRes.data ?? []);
          setToast(message);
        }}
      />
    </div>
  );
}
