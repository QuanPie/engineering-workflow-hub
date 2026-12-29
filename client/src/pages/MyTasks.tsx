import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { addBlocker, getDisplayName, getProjectName, getRole, listCases, uploadEvidence } from "../api";
import { MyTaskCard } from "../components/MyTaskCard";
import { MyTaskModals, type BlockerFormState } from "../components/MyTaskModals";
import { StitchSelect } from "../components/StitchSelect";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { useI18n } from "../i18n";
import type { Case } from "../types";
import { matchesFuzzyQuery } from "../utils/fuzzySearch";
import { taipeiToday } from "../utils/date";
import { compositeWhiteboardPhoto, prepareOriginalPhoto } from "../utils/whiteboardCompositor";

const TABS = [
  { key: "overdue", label: "逾期" },
  { key: "today", label: "今天" },
  { key: "returned", label: "被退回" },
  { key: "stale", label: "卡關需檢視" },
  { key: "open", label: "全部" },
] as const;

export default function MyTasks() {
  const { t } = useI18n();
  const currentRole = getRole();
  const currentActor = localStorage.getItem("eng_actor") || "eng_1";
  const isActorScoped = currentRole === "engineer" || currentRole === "contractor";
  const [engId, setEngId] = useState(() => (isActorScoped ? currentActor : (localStorage.getItem("eng_id") ?? "ALL")));
  const [cases, setCases] = useState<Case[]>([]);
  const [tabCounts, setTabCounts] = useState<Record<string, number>>({});
  const [returnedIds, setReturnedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<string>("open");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [blockerTarget, setBlockerTarget] = useState<Case | null>(null);
  const [blockerForm, setBlockerForm] = useState<BlockerFormState>({
    reason_category: "材料", blocked_by_party_id: "承攬商", blocked_by_trade_id: "水", expected_resume_date: "", note: "",
  });
  const [uploadTarget, setUploadTarget] = useState<Case | null>(null);
  const [uploadPhase, setUploadPhase] = useState<"before" | "during" | "after" | "other">("after");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCaption, setUploadCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [sortBy, setSortBy] = useState<"location" | "time" | "priority">("location");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  useEscapeKey(Boolean(blockerTarget || uploadTarget), () => {
    if (uploadTarget) setUploadTarget(null);
    else if (blockerTarget) setBlockerTarget(null);
  });

  const load = () => {
    setLoading(true);
    setError(null);
    const params: Record<string, string> = { tab };
    if (!isActorScoped && engId && engId !== "ALL") params.engineer_id = engId;
    listCases(params)
      .then((r) => { setCases(r.data); setTabCounts((prev) => ({ ...prev, [tab]: r.data.length })); })
      .catch((e) => setError(String((e as Error)?.message ?? e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const base: Record<string, string> = {};
    if (!isActorScoped && engId && engId !== "ALL") base.engineer_id = engId;
    Promise.all(
      TABS.map((tItem) =>
        listCases({ ...base, tab: tItem.key })
          .then((r) => {
            if (tItem.key === "returned") setReturnedIds(new Set((r.data ?? []).map((c) => c.id)));
            return [tItem.key, r.data.length] as const;
          })
          .catch(() => [tItem.key, 0] as const),
      ),
    ).then((entries) => setTabCounts(Object.fromEntries(entries)));
  }, [engId]);

  useEffect(() => {
    localStorage.setItem("eng_id", engId);
    load();
  }, [tab, engId]);

  const submitBlocker = async () => {
    if (!blockerTarget) return;
    if (!blockerForm.expected_resume_date) { setError("請填寫預計可開始日"); return; }
    setBusy(true);
    setError(null);
    try {
      const isTradeReason = blockerForm.reason_category === "等待前置工序" || blockerForm.reason_category === "其他工種";
      await addBlocker(blockerTarget.id, {
        reason_category: blockerForm.reason_category,
        blocked_by_party_id: isTradeReason ? null : blockerForm.blocked_by_party_id,
        blocked_by_trade_id: isTradeReason ? blockerForm.blocked_by_trade_id : null,
        expected_resume_date: blockerForm.expected_resume_date,
        note: blockerForm.note || null,
      });
      setToast(`已為 #${blockerTarget.case_no} 登記卡關`);
      setBlockerTarget(null);
      setBlockerForm({ reason_category: "材料", blocked_by_party_id: "承攬商", blocked_by_trade_id: "水", expected_resume_date: "", note: "" });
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
      const prepared = await prepareOriginalPhoto(uploadFile);
      const boardLocation = uploadTarget.primary_location_name ?? uploadTarget.location_detail ?? "";
      const boardSummary = uploadCaption.trim();
      const { watermarkedFile } = await compositeWhiteboardPhoto(prepared.originalFile, {
        projectName: getProjectName(),
        reporter: getDisplayName() ?? "system",
        capturedAt: prepared.capturedAt,
        capturedAtSource: prepared.capturedAtSource,
        location: boardLocation,
        summary: boardSummary,
      });
      await uploadEvidence({
        caseId: uploadTarget.id,
        originalFile: prepared.originalFile,
        watermarkedFile,
        phase: uploadPhase,
        caption: boardSummary || undefined,
        boardLocation,
        boardSummary,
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
      : cases.filter((c) => matchesFuzzyQuery(searchQuery, [c.case_no, c.primary_location_name, c.primary_location_code, c.primary_location_aliases, c.location_detail, c.description, c.contractor_party_id]));
    if (sortBy === "location") {
      return [...list].sort((a, b) => (a.primary_location_name || a.location_detail || "未指定區域").trim().localeCompare((b.primary_location_name || b.location_detail || "未指定區域").trim(), "zh-Hant"));
    }
    if (sortBy === "time") {
      return [...list].sort((a, b) => (a.due_date ? String(a.due_date).slice(0, 10) : "9999-12-31").localeCompare(b.due_date ? String(b.due_date).slice(0, 10) : "9999-12-31"));
    }
    const rank = (c: Case) => {
      if (c.is_emergency === 1) return 0;
      const p = String(c.priority ?? "").toLowerCase();
      if (p === "urgent" || p === "急" || p === "緊急" || p === "立即停工") return 1;
      if (p === "general" || p === "一般") return 2;
      return 3;
    };
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [cases, searchQuery, sortBy]);

  const today = taipeiToday();
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();

  return (
    <div className="pb-24 md:pb-16 max-w-2xl mx-auto">
      <header className="sticky top-0 z-30 apple-material apple-hairline apple-shadow-float rounded-3xl flex items-center justify-between px-4 min-h-[56px] mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[20px] leading-[28px] font-bold text-ink tracking-[-0.022em] shrink-0">{t("tasks.title")}</h1>
          {isActorScoped ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-primary-light text-primary text-sm font-medium min-h-[36px]">
              <span className="material-symbols-outlined text-[16px]">person</span>
              <span className="font-mono-num">{currentActor}</span>
            </span>
          ) : (
            <StitchSelect
              ariaLabel="切換工程師"
              value={engId}
              onChange={setEngId}
              className="w-36"
              buttonClassName="h-10 px-2.5 text-sm font-medium bg-primary-light border-primary-light text-primary"
              options={[{ value: "ALL", label: t("tasks.allEngineers") }, { value: "eng_1", label: "eng_1" }, { value: "eng_2", label: "eng_2" }]}
            />
          )}
        </div>
        <button
          type="button"
          aria-label="搜尋案件"
          onClick={() => { setSearchOpen((prev) => !prev); if (searchOpen) setSearchQuery(""); }}
          className={`flex items-center justify-center min-h-[44px] min-w-[44px] -mr-1.5 rounded-2xl transition-colors ${searchOpen ? "bg-primary-light text-primary" : "text-ink-muted hover:bg-surface-muted"}`}
        >
          <span className="material-symbols-outlined text-[24px]">{searchOpen ? "close" : "search"}</span>
        </button>
      </header>

      {searchOpen && (
        <div className="mb-3">
          <input type="text" autoFocus value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="搜尋案號、位置、缺失描述或承攬商..." className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3.5 text-base md:text-sm text-ink focus:border-primary focus:outline-none" />
        </div>
      )}

      {error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-4 py-3 text-sm mb-3 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={load} className="shrink-0 font-semibold underline text-xs hover:opacity-75 transition-opacity">重試</button>
        </div>
      )}
      {toast && <div className="bg-success-bg border border-success/30 text-success rounded-2xl px-4 py-3 text-sm mb-3">{toast}</div>}

      <section aria-label="任務狀態篩選" className="bg-surface border border-border/80 rounded-3xl p-3.5 apple-shadow-card space-y-3 mb-3">
        <div className="relative">
          <span className="material-symbols-outlined text-[18px] text-ink-muted absolute left-3 top-1/2 -translate-y-1/2">search</span>
          <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="搜尋案號、位置、缺失描述..." className="w-full h-10 pl-9 pr-8 rounded-xl border border-border bg-surface text-base md:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery("")} aria-label="清除搜尋" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink">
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
              <button key={tTab.key} type="button" onClick={() => setTab(tTab.key)} className={`h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 border transition-colors ${active ? "bg-primary text-white border-primary" : "bg-surface text-ink-muted border-border hover:bg-surface-muted hover:text-ink"}`}>
                <span>{t(`tasks.tab.${tTab.key}`)}</span>
                {count !== undefined && <span className="font-mono-num text-xs opacity-90">{count}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col gap-3">
        {loading ? (
          <div className="bg-surface border border-border/80 rounded-3xl p-8 apple-shadow-card text-center text-sm text-ink-muted">載入任務清單中...</div>
        ) : !error && filteredCases.length === 0 ? (
          <div className="bg-surface border border-border/80 rounded-3xl p-8 apple-shadow-card text-center text-ink-muted space-y-3">
            <div className="text-sm">{searchQuery ? `找不到符合「${searchQuery}」的任務` : "目前沒有待辦任務"}</div>
            <Link to="/report" className="inline-flex items-center gap-1.5 bg-primary hover:bg-primary-hover text-white rounded-2xl px-4 py-2.5 text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] apple-ease">
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>回報缺失</span>
            </Link>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <span className="text-xs text-ink-muted">{t("tasks.totalPrefix")} <span className="font-mono-num">{filteredCases.length}</span> {t("tasks.totalUnit")}</span>
              <div className="relative inline-block">
                <button type="button" aria-label="排序方式" aria-expanded={sortMenuOpen} onClick={() => setSortMenuOpen((v) => !v)} className="inline-flex items-center gap-1.5 h-8 rounded-xl border border-border bg-surface px-2.5 text-xs font-normal text-ink hover:border-primary/50 hover:bg-surface-muted/40 transition-colors cursor-pointer">
                  <span className="material-symbols-outlined !text-[14px] leading-none text-primary shrink-0 inline-flex items-center">sort</span>
                  <span className="text-xs font-normal leading-none whitespace-nowrap">{t(`tasks.sort.${sortBy}`)}</span>
                  <span className="material-symbols-outlined !text-[14px] leading-none text-ink-muted shrink-0 inline-flex items-center">{sortMenuOpen ? "expand_less" : "expand_more"}</span>
                </button>
                {sortMenuOpen && (
                  <div role="menu" className="absolute right-0 mt-1.5 w-36 rounded-2xl apple-material apple-hairline apple-shadow-float py-1 z-30">
                    {(["location", "time", "priority"] as const).map((key) => {
                      const active = sortBy === key;
                      return (
                        <button key={key} type="button" role="menuitem" onClick={() => { setSortBy(key); setSortMenuOpen(false); }} className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${active ? "bg-primary-light text-primary font-semibold" : "text-ink hover:bg-surface-muted"}`}>
                          <span>{t(`tasks.sort.${key}`)}</span>
                          {active && <span className="material-symbols-outlined !text-[14px] text-primary">check</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            {filteredCases.map((c) => (
              <MyTaskCard
                key={c.id}
                c={c}
                today={today}
                todayMs={todayMs}
                isReturned={returnedIds.has(c.id)}
                onOpenBlocker={setBlockerTarget}
                onOpenUpload={(target) => { setUploadTarget(target); setUploadPhase("after"); }}
              />
            ))}
          </>
        )}
      </div>

      <MyTaskModals
        blockerTarget={blockerTarget} setBlockerTarget={setBlockerTarget}
        blockerForm={blockerForm} setBlockerForm={setBlockerForm} submitBlocker={submitBlocker}
        uploadTarget={uploadTarget} setUploadTarget={setUploadTarget}
        uploadPhase={uploadPhase} setUploadPhase={setUploadPhase}
        uploadFile={uploadFile} setUploadFile={setUploadFile}
        uploadCaption={uploadCaption} setUploadCaption={setUploadCaption}
        submitPhoto={submitPhoto} busy={busy}
      />
    </div>
  );
}
