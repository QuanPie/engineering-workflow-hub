import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { listCases, listContractors, listHandovers } from "../api";
import type { Case, HandoverSummary } from "../types";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";
import { taipeiToday } from "../utils/date";
import { isCaseOverdue } from "../constants/caseStatuses";

export const STATUS_META: Record<string, { label: string; icon: string; badge: string }> = {
  pending_triage: { label: "待確認", icon: "hourglass_top", badge: "bg-surface-muted text-ink-muted border border-border" },
  new: { label: "新建立", icon: "fiber_new", badge: "bg-primary-light text-primary" },
  returned_triage: { label: "簽核退回（待補件）", icon: "undo", badge: "bg-danger-bg text-danger font-semibold" },
  processing: { label: "處理中", icon: "engineering", badge: "bg-warning-bg text-warning" },
  submitted: { label: "待內部驗證", icon: "verified", badge: "bg-primary-light text-primary font-semibold" },
  internally_closed: { label: "內部結案", icon: "check_circle", badge: "bg-success-bg text-success" },
  externally_closed: { label: "外部結案", icon: "task_alt", badge: "bg-success-bg text-success font-semibold" },
  merged: { label: "已合併", icon: "merge", badge: "bg-surface-muted text-ink-muted" },
  voided: { label: "已作廢", icon: "cancel", badge: "bg-surface-muted text-ink-muted line-through" },
};

export type CaseSortKey =
  | "case_no"
  | "primary_location_name"
  | "description"
  | "status"
  | "trade_id"
  | "contractor"
  | "priority"
  | "responsible_engineer_id"
  | "due_date"
  | "handover_names"
  | "visibility";

export type SortDir = "asc" | "desc";

const PRIORITY_RANK: Record<string, number> = {
  low: 1,
  "低": 1,
  general: 2,
  "一般": 2,
  urgent: 3,
  "急": 3,
};

export const PAGE_SIZE = 25;
export const UNASSIGNED_CONTRACTOR = "__unassigned__";

export function useCaseList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [cases, setCases] = useState<Case[]>([]);
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [tab, setTab] = useState(searchParams.get("tab") ?? "");
  const [keyword, setKeyword] = useState(searchParams.get("q") ?? "");
  const deferredKeyword = useDeferredValue(keyword);
  const [trade, setTrade] = useState(searchParams.get("trade") ?? "");
  const [symptom, setSymptom] = useState(searchParams.get("symptom") ?? "");
  const [contractor, setContractor] = useState(searchParams.get("contractor") ?? "");
  const [priority, setPriority] = useState(searchParams.get("priority") ?? "");
  const [engineer, setEngineer] = useState(searchParams.get("engineer") ?? "");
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
  const [resultHandoverId, setResultHandoverId] = useState<string | null>(null);
  const [showAddToHandover, setShowAddToHandover] = useState(false);
  const [showRemoveFromHandover, setShowRemoveFromHandover] = useState(false);
  const [targetHandoverId, setTargetHandoverId] = useState("");
  const [addingToHandover, setAddingToHandover] = useState(false);
  const [contractorNameMap, setContractorNameMap] = useState<Record<string, string>>({});
  const [sortKey, setSortKey] = useState<CaseSortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const toggleSort = (key: CaseSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    setPage(1);
  };

  useEffect(() => {
    setStatus(searchParams.get("status") ?? "");
    const ho = searchParams.get("handoverId");
    if (ho !== null) setHandoverId(ho);
    setTab(searchParams.get("tab") ?? "");
    setKeyword(searchParams.get("q") ?? "");
    setTrade(searchParams.get("trade") ?? "");
    setSymptom(searchParams.get("symptom") ?? "");
    setContractor(searchParams.get("contractor") ?? "");
    setPriority(searchParams.get("priority") ?? "");
    setEngineer(searchParams.get("engineer") ?? "");
    setEmergencyOnly(searchParams.get("emergency") === "1");
    setOverdueOnly(searchParams.get("tab") === "overdue");
    setBlockedOnly(searchParams.get("blocked") === "1");
  }, [searchParams]);

  // Reflect local filter state back into the URL (replaceState, no per-keystroke
  // history spam). Back/forward changes are handled by the effect above.
  const lastUrlRef = useRef(searchParams.toString());
  useEffect(() => {
    const current = searchParams.toString();
    if (current !== lastUrlRef.current) {
      lastUrlRef.current = current;
      return;
    }
    const next = new URLSearchParams(searchParams);
    const write = (key: string, value: string) => {
      if (value) next.set(key, value);
      else next.delete(key);
    };
    write("q", keyword);
    write("status", status);
    write("trade", trade);
    write("symptom", symptom);
    write("contractor", contractor);
    write("priority", priority);
    write("engineer", engineer);
    write("emergency", emergencyOnly ? "1" : "");
    write("blocked", blockedOnly ? "1" : "");
    write("handoverId", handoverId);
    write("tab", overdueOnly ? "overdue" : tab === "overdue" ? "" : tab);
    const serialized = next.toString();
    if (serialized !== current) {
      lastUrlRef.current = serialized;
      setSearchParams(next, { replace: true });
    }
  }, [keyword, status, trade, symptom, contractor, priority, engineer, emergencyOnly, blockedOnly, handoverId, overdueOnly, tab, searchParams, setSearchParams]);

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

  const today = taipeiToday();

  const unclassifiedCount = useMemo(
    () => cases.filter((c) => !c.trade_id && !c.symptom_id && c.status !== "merged" && c.status !== "voided").length,
    [cases],
  );

  const engineerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cases) {
      if (c.responsible_engineer_id) {
        map.set(
          c.responsible_engineer_id,
          c.responsible_engineer_name || c.responsible_engineer_id,
        );
      }
    }
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "zh-Hant"));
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
    if (deferredKeyword.trim()) {
      rows = rows.filter((c) =>
        matchesFuzzyQuery(deferredKeyword, [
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
      rows = rows.filter((c) => isCaseOverdue(c, today));
    }
    if (blockedOnly) rows = rows.filter((c) => (c.active_blocker_count ?? 0) > 0);
    if (unclassifiedOnly) rows = rows.filter((c) => !c.trade_id && !c.symptom_id);
    if (hideExternallyClosed && status !== "externally_closed" && !handoverId) {
      rows = rows.filter((c) => c.status !== "externally_closed");
    }
    return rows;
  }, [cases, deferredKeyword, trade, symptom, contractor, priority, engineer, emergencyOnly, overdueOnly, blockedOnly, unclassifiedOnly, handoverId, hideExternallyClosed, status, today]);

  useEffect(() => {
    setPage(1);
  }, [keyword, status, trade, symptom, contractor, priority, engineer, emergencyOnly, overdueOnly, blockedOnly, unclassifiedOnly, handoverId, hideExternallyClosed]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    const getVal = (c: Case): string | number => {
      switch (sortKey) {
        case "case_no": return c.case_no ?? "";
        case "primary_location_name": return c.primary_location_name ?? "";
        case "description": return c.description ?? "";
        case "status": return STATUS_META[c.status]?.label ?? c.status ?? "";
        case "trade_id": return c.trade_id ?? "";
        case "contractor": {
          const id = c.contractor_party_id?.trim();
          return id ? (contractorNameMap[id] ?? id) : "";
        }
        case "priority": return PRIORITY_RANK[c.priority ?? ""] ?? 0;
        case "responsible_engineer_id": return c.responsible_engineer_name || c.responsible_engineer_id || "";
        case "due_date": return c.due_date ? String(c.due_date).slice(0, 10) : "";
        case "handover_names": return (c.handover_names ?? []).join("、");
        case "visibility": return c.visibility ?? "";
      }
    };
    return [...filtered].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      const sa = String(av);
      const sb = String(bv);
      if (!sa && sb) return 1;
      if (sa && !sb) return -1;
      return sa.localeCompare(sb, "zh-Hant") * dir;
    });
  }, [filtered, sortKey, sortDir, contractorNameMap]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return sorted.slice(start, start + PAGE_SIZE);
  }, [sorted, page]);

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
    resultHandoverId, setResultHandoverId,
    showAddToHandover, setShowAddToHandover, showRemoveFromHandover, setShowRemoveFromHandover,
    targetHandoverId, setTargetHandoverId, addingToHandover, setAddingToHandover,
    today, unclassifiedCount, engineerOptions, contractorOptions, hasUnassignedContractor, contractorNameMap,
    activeFilterCount, filtered, totalPages, paged, sortKey, sortDir, toggleSort, clearFilters, toggleSelectAll, toggleRow, reload,
  };
}
