import { useEffect, useMemo, useState } from "react";
import { addBlocker, getRole, listCases, uploadEvidence } from "../api";
import type { Case } from "../types";
import { Link, useNavigate } from "react-router-dom";
import { useI18n } from "../i18n";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { StitchSelect } from "../components/StitchSelect";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";

const STATUS_META: Record<
  string,
  { label: string; icon: string; badgeClass: string }
> = {
  new: {
    label: "新建立",
    icon: "fiber_new",
    badgeClass: "bg-[#D5E3FF] text-[#124782]",
  },
  processing: {
    label: "處理中",
    icon: "pending",
    badgeClass: "bg-[#FFDCBD] text-[#693C00]",
  },
  submitted: {
    label: "待內部驗證",
    icon: "fact_check",
    badgeClass: "bg-[#E6EEFF] text-[#1E4F8A]",
  },
  internally_closed: {
    label: "內部結案",
    icon: "check_circle",
    badgeClass: "bg-[#D7F5DF] text-[#146C2E]",
  },
  externally_closed: {
    label: "外部結案",
    icon: "verified",
    badgeClass: "bg-[#D7F5DF] text-[#146C2E]",
  },
  merged: {
    label: "已合併",
    icon: "merge",
    badgeClass: "bg-[#E6EEFF] text-[#424750]",
  },
};

const TABS = [
  { key: "overdue", label: "逾期" },
  { key: "today", label: "今天" },
  { key: "returned", label: "被退回" },
  { key: "stale", label: "卡關需檢視" },
  { key: "open", label: "全部" },
] as const;

const BLOCKER_REASONS = ["材料", "業主進場", "其他工種", "等待前置工序", "設計澄清", "天候", "其他"];
const TRADES = ["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"];

export default function MyTasks() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const currentRole = getRole();
  const currentActor = localStorage.getItem("eng_actor") || "eng_1";
  const isEngineerLocked = currentRole === "engineer";
  const [engId, setEngId] = useState(() =>
    isEngineerLocked ? currentActor : (localStorage.getItem("eng_id") ?? "ALL")
  );
  const [cases, setCases] = useState<Case[]>([]);
  const [tabCounts, setTabCounts] = useState<Record<string, number>>({});
  const [returnedIds, setReturnedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<string>("open");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // M5 登記卡關 drawer
  const [blockerTarget, setBlockerTarget] = useState<Case | null>(null);
  const [blockerForm, setBlockerForm] = useState({
    reason_category: "材料",
    blocked_by_party_id: "承攬商",
    blocked_by_trade_id: "水",
    expected_resume_date: "",
    note: "",
  });

  // Quick photo upload modal
  const [uploadTarget, setUploadTarget] = useState<Case | null>(null);

  useEscapeKey(Boolean(blockerTarget || uploadTarget), () => {
    if (uploadTarget) setUploadTarget(null);
    else if (blockerTarget) setBlockerTarget(null);
  });
  const [uploadPhase, setUploadPhase] = useState<"before" | "during" | "after" | "other">("after");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCaption, setUploadCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [sortBy, setSortBy] = useState<"location" | "time" | "priority">("location");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    const params: Record<string, string> = { tab };
    if (engId && engId !== "ALL") params.engineer_id = engId;
    listCases(params)
      .then((r) => {
        setCases(r.data);
        setTabCounts((prev) => ({ ...prev, [tab]: r.data.length }));
      })
      .catch((e) => setError(String((e as Error)?.message ?? e)))
      .finally(() => setLoading(false));
  };

  // Load badge counts for all tabs when engineer filter changes
  useEffect(() => {
    const base: Record<string, string> = {};
    if (engId && engId !== "ALL") base.engineer_id = engId;
    Promise.all(
      TABS.map((t) =>
        listCases({ ...base, tab: t.key })
          .then((r) => {
            if (t.key === "returned") {
              setReturnedIds(new Set((r.data ?? []).map((c) => c.id)));
            }
            return [t.key, r.data.length] as const;
          })
          .catch(() => [t.key, 0] as const)
      )
    ).then((entries) => {
      setTabCounts(Object.fromEntries(entries));
    });
  }, [engId]);

  useEffect(() => {
    localStorage.setItem("eng_id", engId);
    load();
  }, [tab, engId]);

  const submitBlocker = async () => {
    if (!blockerTarget) return;
    if (!blockerForm.expected_resume_date) {
      setError("請填寫預計可開始日");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const isTradeReason =
        blockerForm.reason_category === "等待前置工序" || blockerForm.reason_category === "其他工種";
      await addBlocker(blockerTarget.id, {
        reason_category: blockerForm.reason_category,
        blocked_by_party_id: isTradeReason ? null : blockerForm.blocked_by_party_id,
        blocked_by_trade_id: isTradeReason ? blockerForm.blocked_by_trade_id : null,
        expected_resume_date: blockerForm.expected_resume_date,
        note: blockerForm.note || null,
        entered_by: engId === "ALL" ? "engineer" : engId,
      });
      setToast(`已為 #${blockerTarget.case_no} 登記卡關`);
      setBlockerTarget(null);
      setBlockerForm({
        reason_category: "材料",
        blocked_by_party_id: "承攬商",
        blocked_by_trade_id: "水",
        expected_resume_date: "",
        note: "",
      });
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const submitPhoto = async () => {
    if (!uploadTarget || !uploadFile) return;
    setBusy(true);
    setError(null);
    try {
      await uploadEvidence({
        caseId: uploadTarget.id,
        file: uploadFile,
        phase: uploadPhase,
        caption: uploadCaption || undefined,
        uploaded_by: engId === "ALL" ? "engineer" : engId,
      });
      setToast(`已上傳照片至 #${uploadTarget.case_no}（${uploadPhase}）`);
      setUploadTarget(null);
      setUploadFile(null);
      setUploadCaption("");
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const filteredCases = useMemo(() => {
    const list = !searchQuery.trim()
      ? cases
      : cases.filter((c) =>
          matchesFuzzyQuery(searchQuery, [
            c.case_no,
            c.primary_location_name,
            c.primary_location_code,
            c.primary_location_aliases,
            c.location_detail,
            c.description,
            c.contractor_party_id,
          ])
        );
    if (sortBy === "location") {
      return [...list].sort((a, b) => {
        const locA = (a.primary_location_name || a.location_detail || "未指定區域").trim();
        const locB = (b.primary_location_name || b.location_detail || "未指定區域").trim();
        return locA.localeCompare(locB, "zh-Hant");
      });
    }
    if (sortBy === "time") {
      return [...list].sort((a, b) => {
        const dA = a.due_date ? String(a.due_date).slice(0, 10) : "9999-12-31";
        const dB = b.due_date ? String(b.due_date).slice(0, 10) : "9999-12-31";
        return dA.localeCompare(dB);
      });
    }
    if (sortBy === "priority") {
      const rank = (c: Case) => {
        if (c.is_emergency === 1) return 0;
        const p = String(c.priority ?? "").toLowerCase();
        if (p === "urgent" || p === "急" || p === "緊急" || p === "立即停工") return 1;
        if (p === "general" || p === "一般") return 2;
        return 3;
      };
      return [...list].sort((a, b) => rank(a) - rank(b));
    }
    return list;
  }, [cases, searchQuery, sortBy]);

  const today = new Date().toISOString().slice(0, 10);
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();

  const renderCard = (c: Case) => {
    const dueStr = c.due_date ? String(c.due_date).slice(0, 10) : null;
    const dueMs = dueStr ? new Date(`${dueStr}T00:00:00Z`).getTime() : null;
    const isOverdue = Boolean(
      dueStr && dueStr < today && c.status !== "externally_closed" && c.status !== "merged"
    );
    const isToday = Boolean(dueStr && dueStr === today);
    const overdueDays = dueMs !== null && isOverdue ? Math.floor((todayMs - dueMs) / 86400000) : 0;
    const remainDays =
      dueMs !== null && !isOverdue ? Math.max(0, Math.floor((dueMs - todayMs) / 86400000)) : 0;
    const blocked = (c.active_blocker_count ?? 0) > 0;
    const missingAfter = c.status === "processing" && (c.after_photo_count ?? 0) === 0;
    const locationText = [
      c.primary_location_name?.trim(),
      c.location_detail?.replace(/^區域:\s*/, "").trim(),
    ]
      .filter(Boolean)
      .join(" / ");
    const statusMeta = STATUS_META[c.status] ?? {
      label: c.status,
      icon: "info",
      badgeClass: "bg-[#E6EEFF] text-[#424750]",
    };

    return (
      <article
        key={c.id}
        className={`bg-[#FFFFFF] border border-[#C3C6D1] ${
          blocked ? "border-l-4 border-l-[#FE5E2F]" : ""
        } rounded-xl shadow-sm p-4 flex flex-col gap-2.5 transition-all duration-150 hover:border-[#1E4F8A]/50`}
      >
        {/* Row 1: Case No + Flags + Status Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <Link
              to={`/cases/${c.id}`}
              className="font-mono-num text-sm font-medium text-[#424750] hover:text-[#1E4F8A] hover:underline"
            >
              #{c.case_no}
            </Link>
            {returnedIds.has(c.id) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-semibold">
                <span className="material-symbols-outlined text-[14px]">undo</span>
                <span>被退回</span>
              </span>
            )}
            {c.due_date &&
              String(c.due_date).slice(0, 10) < new Date().toISOString().slice(0, 10) &&
              !["internally_closed", "externally_closed", "merged"].includes(c.status) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFDAD6] text-[#BA1A1A] text-xs font-semibold">
                  <span className="material-symbols-outlined text-[14px]">schedule</span>
                  <span>已逾期</span>
                </span>
              )}
            {c.is_emergency ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFDAD6] text-[#BA1A1A] text-xs font-medium">
                <span
                  className="material-symbols-outlined text-[15px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  flag
                </span>
                <span>{t("tasks.emergency")}</span>
              </span>
            ) : null}
            {blocked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFDBD1] text-[#B12D00] text-xs font-medium">
                <span className="material-symbols-outlined text-[15px]">block</span>
                <span>{t("tasks.blocked")}</span>
              </span>
            )}
          </div>
          <span
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${statusMeta.badgeClass}`}
          >
            <span className="material-symbols-outlined text-[15px]">{statusMeta.icon}</span>
            <span>{t(`status.${c.status}`) !== `status.${c.status}` ? t(`status.${c.status}`) : statusMeta.label}</span>
          </span>
        </div>

        {/* Row 2: Location Headline + Description */}
        <Link to={`/cases/${c.id}`} className="flex flex-col gap-1 group">
          <h2 className="text-[16px] leading-[24px] font-semibold text-[#121C2A] group-hover:text-[#1E4F8A] transition-colors">
            {t("tasks.location")}：{locationText}
          </h2>
          <p className="text-[15px] leading-[22px] text-[#424750] line-clamp-2">{c.description}</p>
          {(c.improvement_method || c.remark) && (
            <p className="text-xs text-[#737781] line-clamp-1">
              {c.improvement_method ?? c.remark}
            </p>
          )}
        </Link>

        {/* Row 3: Footer Metadata (Due Date, Contractor, Missing Photo) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C3C6D1]/50 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono-num text-[#737781]">{dueStr ?? t("tasks.noDueDate")}</span>
            {dueStr && (
              <span
                className={
                  isOverdue ? "font-semibold text-[#BA1A1A]" : "font-medium text-[#424750]"
                }
              >
                {isOverdue
                  ? `${t("tasks.overduePrefix")} ${overdueDays} ${t("tasks.daysUnit")}`
                  : isToday
                    ? t("tasks.today")
                    : `${t("tasks.remainPrefix")} ${remainDays} ${t("tasks.daysUnit")}`}
              </span>
            )}
            {c.contractor_party_id && (
              <span className="text-[#424750]">· {c.contractor_party_id}</span>
            )}
          </div>

          {missingAfter && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#693C00] shrink-0">
              <span className="material-symbols-outlined text-[15px]">no_photography</span>
              <span>{t("tasks.missingAfterPhoto")}</span>
            </span>
          )}
        </div>

        {/* Quick Actions for Processing Cases */}
        {c.status === "processing" && (
          <div className="pt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setBlockerTarget(c)}
              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#FE5E2F]/40 bg-[#FFDBD1]/50 text-[#872000] text-xs font-semibold hover:bg-[#FFDBD1] transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">block</span>
              <span>{t("tasks.action.blocker")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadTarget(c);
                setUploadPhase("after");
              }}
              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1E4F8A]/30 bg-[#EFF4FF] text-[#1E4F8A] text-xs font-semibold hover:bg-[#D5E3FF] transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">add_a_photo</span>
              <span>{t("tasks.action.upload")}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/cases/${c.id}/submit`)}
              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E4F8A] hover:bg-[#00386D] text-white text-xs font-semibold transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">check_circle</span>
              <span>{t("tasks.action.submit")}</span>
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="pb-24 md:pb-16 max-w-2xl mx-auto">
      {/* Stitch M1 Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF] border border-[#C3C6D1]/70 rounded-xl shadow-sm flex items-center justify-between px-4 min-h-[56px] mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[20px] leading-[28px] font-bold text-[#121C2A] tracking-tight shrink-0">
            {t("tasks.title")}
          </h1>
          {isEngineerLocked ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EFF4FF] text-[#1E4F8A] text-sm font-medium min-h-[36px]">
              <span className="material-symbols-outlined text-[16px]">person</span>
              <span className="font-mono-num">{currentActor}</span>
            </span>
          ) : (
            <StitchSelect
              ariaLabel="切換工程師"
              value={engId}
              onChange={setEngId}
              className="w-36"
              buttonClassName="h-10 px-2.5 text-sm font-medium bg-[#EFF4FF] border-[#EFF4FF] text-[#1E4F8A]"
              options={[
                { value: "ALL", label: t("tasks.allEngineers") },
                { value: "eng_1", label: "eng_1" },
                { value: "eng_2", label: "eng_2" },
              ]}
            />
          )}
        </div>

        <button
          type="button"
          aria-label="搜尋案件"
          onClick={() => {
            setSearchOpen((prev) => !prev);
            if (searchOpen) setSearchQuery("");
          }}
          className={`flex items-center justify-center min-h-[44px] min-w-[44px] -mr-1.5 rounded-lg transition-colors ${
            searchOpen
              ? "bg-[#EFF4FF] text-[#1E4F8A]"
              : "text-[#424750] hover:bg-[#EFF4FF]"
          }`}
        >
          <span className="material-symbols-outlined text-[24px]">
            {searchOpen ? "close" : "search"}
          </span>
        </button>
      </header>

      {/* Expandable Search Input */}
      {searchOpen && (
        <div className="mb-3">
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋案號、位置、缺失描述或承攬商..."
            className="w-full min-h-[44px] rounded-xl border border-[#C3C6D1] bg-[#FFFFFF] px-3.5 text-sm text-[#121C2A] focus:border-[#1E4F8A] focus:outline-none shadow-sm"
          />
        </div>
      )}

      {error && (
        <div className="bg-[#FFDAD6] border border-[#BA1A1A]/30 text-[#BA1A1A] rounded-xl px-4 py-3 text-sm mb-3 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={load}
            className="shrink-0 font-semibold underline text-xs"
          >
            重試
          </button>
        </div>
      )}
      {toast && (
        <div className="bg-[#D7F5DF] border border-[#146C2E]/30 text-[#146C2E] rounded-xl px-4 py-3 text-sm mb-3">
          {toast}
        </div>
      )}

      {/* 參考 Case 清單的篩選工具列卡片 */}
      <section aria-label="任務狀態篩選" className="bg-surface border border-border rounded-[10px] p-3.5 shadow-sm space-y-3 mb-3">
        <div className="relative">
          <span className="material-symbols-outlined text-[18px] text-ink-muted absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋案號、位置、缺失描述..."
            className="w-full h-10 pl-9 pr-8 rounded-lg border border-border bg-surface text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="清除搜尋"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>

        <div className="pt-2.5 border-t border-border flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-ink-muted mr-0.5">快速篩選：</span>
          {TABS.map((tTab) => {
            const active = tab === tTab.key;
            const count = tabCounts[tTab.key];
            return (
              <button
                key={tTab.key}
                type="button"
                onClick={() => setTab(tTab.key)}
                className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                  active
                    ? "bg-primary text-white border-primary shadow-sm"
                    : "bg-surface text-ink-muted border-border hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <span>{t(`tasks.tab.${tTab.key}`)}</span>
                {count !== undefined && (
                  <span className="font-mono-num text-[11px] opacity-90">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Stitch M1 Card Stack */}
      <div className="flex flex-col gap-3">
        {loading ? (
          <div className="bg-[#FFFFFF] border border-[#C3C6D1] rounded-xl p-8 text-center text-sm text-[#424750]">
            載入任務清單中...
          </div>
        ) : !error && filteredCases.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#C3C6D1] rounded-xl p-8 text-center text-[#424750] space-y-3">
            <div className="text-sm">
              {searchQuery ? `找不到符合「${searchQuery}」的任務` : "目前沒有待辦任務"}
            </div>
            <Link
              to="/report"
              className="inline-flex items-center gap-1.5 bg-[#1E4F8A] hover:bg-[#00386D] text-white rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>回報缺失</span>
            </Link>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <span className="text-xs text-ink-muted">
                {t("tasks.totalPrefix")} {filteredCases.length} {t("tasks.totalUnit")}
              </span>
              <div className="relative inline-block">
                <button
                  type="button"
                  aria-label="排序方式"
                  aria-expanded={sortMenuOpen}
                  onClick={() => setSortMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-normal text-ink hover:border-primary/50 hover:bg-surface-muted/40 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined !text-[14px] leading-none text-primary shrink-0 inline-flex items-center">
                    sort
                  </span>
                  <span className="text-xs font-normal leading-none whitespace-nowrap">
                    {t(`tasks.sort.${sortBy}`)}
                  </span>
                  <span className="material-symbols-outlined !text-[14px] leading-none text-ink-muted shrink-0 inline-flex items-center">
                    {sortMenuOpen ? "expand_less" : "expand_more"}
                  </span>
                </button>
                {sortMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-36 rounded-lg border border-border bg-surface shadow-lg py-1 z-30"
                  >
                    {(["location", "time", "priority"] as const).map((key) => {
                      const active = sortBy === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setSortBy(key);
                            setSortMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${
                            active
                              ? "bg-primary-light text-primary font-semibold"
                              : "text-ink hover:bg-surface-muted"
                          }`}
                        >
                          <span>{t(`tasks.sort.${key}`)}</span>
                          {active && (
                            <span className="material-symbols-outlined !text-[14px] text-primary">
                              check
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            {filteredCases.map(renderCard)}
          </>
        )}
      </div>

      {/* 底部導覽列已統一由 App.tsx MobileBottomNav 提供 */}

      {/* M5 登記卡關 Drawer */}
      {blockerTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setBlockerTarget(null)}
        >
          <div
            className="absolute right-0 top-0 h-full w-full max-w-md bg-white/90 backdrop-blur-md shadow-2xl p-5 overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pb-2 border-b border-[#C3C6D1]/60">
              <h2 className="font-bold text-lg text-[#121C2A]">
                登記卡關 — #{blockerTarget.case_no}
              </h2>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#424750] mb-1.5">
                卡關原因（必填）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {BLOCKER_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setBlockerForm({ ...blockerForm, reason_category: r })}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium border transition ${
                      blockerForm.reason_category === r
                        ? "bg-[#B12D00] text-white border-[#B12D00]"
                        : "bg-white text-[#424750] border-[#C3C6D1] hover:bg-[#EFF4FF]"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {blockerForm.reason_category === "等待前置工序" ||
            blockerForm.reason_category === "其他工種" ? (
              <div>
                <label className="block text-xs font-medium text-[#424750] mb-1">
                  前置工種（必填）
                </label>
                <StitchSelect
                  ariaLabel="前置工種"
                  value={blockerForm.blocked_by_trade_id}
                  onChange={(v) => setBlockerForm({ ...blockerForm, blocked_by_trade_id: v })}
                  buttonClassName="h-11 px-3 text-sm"
                  options={TRADES.map((t) => ({ value: t, label: t }))}
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-[#424750] mb-1">
                  卡在誰（必填）
                </label>
                <StitchSelect
                  ariaLabel="卡在誰"
                  value={blockerForm.blocked_by_party_id}
                  onChange={(v) => setBlockerForm({ ...blockerForm, blocked_by_party_id: v })}
                  buttonClassName="h-11 px-3 text-sm"
                  options={[
                    { value: "承攬商", label: "承攬商" },
                    { value: "甲方", label: "甲方" },
                    { value: "監造", label: "監造" },
                    { value: "平行包", label: "平行包" },
                    { value: "我方", label: "我方" },
                  ]}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#424750] mb-1">
                預計可開始日（必填）
              </label>
              <input
                type="date"
                value={blockerForm.expected_resume_date}
                onChange={(e) =>
                  setBlockerForm({ ...blockerForm, expected_resume_date: e.target.value })
                }
                className="w-full min-h-[44px] border border-[#C3C6D1] rounded-lg px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#424750] mb-1">備註</label>
              <input
                placeholder="例如：等鋁窗進料"
                value={blockerForm.note}
                onChange={(e) => setBlockerForm({ ...blockerForm, note: e.target.value })}
                className="w-full min-h-[44px] border border-[#C3C6D1] rounded-lg px-3 text-sm"
              />
            </div>

            <div className="text-xs text-[#424750] bg-[#EFF4FF] rounded-lg p-3">
              卡關不是狀態，Case 仍為處理中。非承攬商造成的卡關，會在延遲統計中扣除。
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                className="min-h-[44px] px-4 py-2 border border-[#C3C6D1] rounded-lg text-sm font-medium text-[#424750]"
                onClick={() => setBlockerTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                className="min-h-[44px] px-4 py-2 bg-[#B12D00] text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                onClick={submitBlocker}
              >
                {busy ? "登記中..." : "登記卡關"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 上傳照片 Modal */}
      {uploadTarget && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center z-50"
          role="dialog"
          aria-modal="true"
          onClick={() => setUploadTarget(null)}
        >
          <div
            className="bg-white/90 backdrop-blur-md w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-bold text-lg text-[#121C2A]">
              上傳照片 — #{uploadTarget.case_no}
            </h2>
            <div>
              <label className="block text-xs font-medium text-[#424750] mb-1">照片階段</label>
              <StitchSelect
                ariaLabel="照片階段"
                value={uploadPhase}
                onChange={(v) => setUploadPhase(v as any)}
                buttonClassName="h-11 px-3 text-sm"
                options={[
                  { value: "before", label: "改善前" },
                  { value: "during", label: "施作中" },
                  { value: "after", label: "改善後" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#424750] mb-1">選擇圖片</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                className="w-full text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#424750] mb-1">說明（選填）</label>
              <input
                placeholder="例如：填縫完工近照"
                value={uploadCaption}
                onChange={(e) => setUploadCaption(e.target.value)}
                className="w-full min-h-[44px] border border-[#C3C6D1] rounded-lg px-3 text-sm"
              />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                className="min-h-[44px] px-4 py-2 border border-[#C3C6D1] rounded-lg text-sm font-medium text-[#424750]"
                onClick={() => setUploadTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy || !uploadFile}
                className="min-h-[44px] px-4 py-2 bg-[#1E4F8A] hover:bg-[#00386D] text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                onClick={submitPhoto}
              >
                {busy ? "上傳中..." : "上傳"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
