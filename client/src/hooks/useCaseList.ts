import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getHandoverCandidates, listCases, listContractors, listHandovers, listLocations } from "../api";
import type { Case, HandoverCandidate, HandoverSummary, LocationItem } from "../types";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";

export const STATUS_META: Record<string, { label: string; icon: string; badge: string }> = {
  pending_triage: { label: "待確認", icon: "hourglass_top", badge: "bg-surface-muted text-ink-muted border border-border" },
  new: { label: "新建立", icon: "fiber_new", badge: "bg-primary-light text-primary" },
  returned_triage: { label: "已退回補件", icon: "undo", badge: "bg-warning-bg text-warning" },
  processing: { label: "處理中", icon: "engineering", badge: "bg-warning-bg text-warning" },
  submitted: { label: "待內部驗證", icon: "verified", badge: "bg-primary-light text-primary font-semibold" },
  internally_closed: { label: "內部結案", icon: "check_circle", badge: "bg-success-bg text-success" },
  externally_closed: { label: "外部結案", icon: "task_alt", badge: "bg-success-bg text-success font-semibold" },
  merged: { label: "已合併", icon: "merge", badge: "bg-surface-muted text-ink-muted" },
  voided: { label: "已作廢", icon: "cancel", badge: "bg-surface-muted text-ink-muted line-through" },
};

export const PAGE_SIZE = 25;
export const UNASSIGNED_CONTRACTOR = "__unassigned__";

export function useCaseList() {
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
  const [hideExternallyClosed, setHideExternallyClosed] = useState(() => searchParams.get("status") !== "externally_closed");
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
  const [contractorNameMap, setContractorNameMap] = useState<Record<string, string>>({});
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

  const fetchCases = async (): Promise<boolean> => {
    const params: Record<string, string> = {};
    if (status) params.status = status;
    if (tab && tab !== "overdue") params.tab = tab;
    if (emergencyOnly) params.emergency = "1";
    try {
      const r = await listCases(params);
      setCases(r.data ?? []);
      setError(null);
      return true;
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
      return false;
    }
  };

  const fetchMeta = async (): Promise<boolean> => {
    try {
      const [hRes, cRes] = await Promise.all([listHandovers(), listContractors()]);
      setHandovers(hRes.data ?? []);
      const map: Record<string, string> = {};
      for (const r of cRes?.data ?? []) {
        if (r.id && r.name) map[r.id] = r.name;
      }
      setContractorNameMap(map);
      return true;
    } catch {
      return false;
    }
  };

  const reload = async (): Promise<boolean> => {
    const [casesOk] = await Promise.all([fetchCases(), fetchMeta()]);
    return casesOk;
  };

  useEffect(() => {
    void fetchCases();
  }, [status, tab, emergencyOnly]);

  useEffect(() => {
    void fetchMeta();
  }, []);

  useEffect(() => {
    if (!showCreateHandover) return;
    listLocations().then((r) => setLocations(r ?? [])).catch((e) => setError(String(e?.message ?? e)));
  }, [showCreateHandover]);

  useEffect(() => {
    if (!showCreateHandover || selectedLocationIds.length === 0) {
      setCandidates([]);
      setSelectedCandidateIds([]);
      return;
    }
    setCandidateLoading(true);
    getHandoverCandidates(selectedLocationIds)
      .then((r) => {
        setCandidates(r.data);
        setSelectedCandidateIds(r.data.map((c) => c.case_id));
      })
      .catch((e) => {
        setCandidates([]);
        setError(String(e?.message ?? e));
      })
      .finally(() => setCandidateLoading(false));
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
    if (handoverId === "__any__") rows = rows.filter((c) => (c.handover_ids ?? []).length > 0);
    else if (handoverId) rows = rows.filter((c) => (c.handover_ids ?? []).includes(handoverId));
    if (keyword.trim()) {
      rows = rows.filter((c) =>
        matchesFuzzyQuery(keyword, [
          c.case_no, c.description, c.primary_location_name, c.primary_location_code,
          c.primary_location_aliases, c.location_detail, c.contractor_party_id,
        ]),
      );
    }
    if (trade) rows = rows.filter((c) => c.trade_id === trade);
    if (symptom) rows = rows.filter((c) => c.symptom_id === symptom);
    if (contractor) {
      rows = contractor === UNASSIGNED_CONTRACTOR
        ? rows.filter((c) => !c.contractor_party_id?.trim())
        : rows.filter((c) => c.contractor_party_id?.trim() === contractor);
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
        (c) => c.due_date && String(c.due_date).slice(0, 10) < today &&
          c.status !== "externally_closed" && c.status !== "merged" && c.status !== "voided",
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
    setStatus(""); setTab(""); setKeyword(""); setTrade(""); setSymptom("");
    setContractor(""); setHandoverId(""); setPriority(""); setEngineer("");
    setEmergencyOnly(false); setOverdueOnly(false); setBlockedOnly(false);
    setUnclassifiedOnly(false); setHideExternallyClosed(true); setSearchParams({});
  };

  const toggleSelectAll = () => {
    const pageIds = paged.map((c) => c.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    const next = new Set(selectedIds);
    if (allSelected) pageIds.forEach((id) => next.delete(id));
    else pageIds.forEach((id) => next.add(id));
    setSelectedIds(next);
  };

  const toggleRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  return {
    searchParams, setSearchParams, cases, setCases, status, setStatus, keyword, setKeyword,
    trade, setTrade, symptom, setSymptom, contractor, setContractor, priority, setPriority,
    engineer, setEngineer, emergencyOnly, setEmergencyOnly, overdueOnly, setOverdueOnly,
    blockedOnly, setBlockedOnly, unclassifiedOnly, setUnclassifiedOnly,
    hideExternallyClosed, setHideExternallyClosed, bannerDismissed, setBannerDismissed,
    filtersOpen, setFiltersOpen, selectedIds, setSelectedIds, page, setPage,
    toast, setToast, error, setError, handovers, setHandovers, handoverId, setHandoverId,
    showHandoverManager, setShowHandoverManager, resultHandoverId, setResultHandoverId,
    showAddToHandover, setShowAddToHandover, showRemoveFromHandover, setShowRemoveFromHandover,
    targetHandoverId, setTargetHandoverId, addingToHandover, setAddingToHandover,
    showCreateHandover, setShowCreateHandover, newHandoverName, setNewHandoverName,
    newHandoverDate, setNewHandoverDate, confirmingHandover, setConfirmingHandover,
    creatingHandover, setCreatingHandover, locations, selectedLocationIds, setSelectedLocationIds,
    candidates, selectedCandidateIds, setSelectedCandidateIds, candidateLoading,
    today, unclassifiedCount, engineerOptions, contractorOptions, hasUnassignedContractor, contractorNameMap,
    activeFilterCount, filtered, totalPages, paged, clearFilters, toggleSelectAll, toggleRow, reload,
  };
}
