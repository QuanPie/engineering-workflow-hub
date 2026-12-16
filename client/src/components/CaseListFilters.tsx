import type { HandoverSummary } from "../types";
import { STATUS_META, UNASSIGNED_CONTRACTOR } from "../hooks/useCaseList";
import { StitchSelect } from "./StitchSelect";

interface CaseListFiltersProps {
  keyword: string;
  setKeyword: (v: string) => void;
  filtersOpen: boolean;
  setFiltersOpen: (fn: (v: boolean) => boolean) => void;
  activeFilterCount: number;
  clearFilters: () => void;
  status: string;
  setStatus: (v: string) => void;
  trade: string;
  setTrade: (v: string) => void;
  symptom: string;
  setSymptom: (v: string) => void;
  contractor: string;
  setContractor: (v: string) => void;
  contractorOptions: string[];
  hasUnassignedContractor: boolean;
  priority: string;
  setPriority: (v: string) => void;
  engineer: string;
  setEngineer: (v: string) => void;
  engineerOptions: string[];
  handoverId: string;
  setHandoverId: (v: string) => void;
  handovers: HandoverSummary[];
  emergencyOnly: boolean;
  setEmergencyOnly: (fn: (v: boolean) => boolean) => void;
  overdueOnly: boolean;
  setOverdueOnly: (fn: (v: boolean) => boolean) => void;
  blockedOnly: boolean;
  setBlockedOnly: (fn: (v: boolean) => boolean) => void;
  unclassifiedOnly: boolean;
  setUnclassifiedOnly: (fn: (v: boolean) => boolean) => void;
  hideExternallyClosed: boolean;
  setHideExternallyClosed: (fn: (v: boolean) => boolean) => void;
  bannerDismissed: boolean;
  setBannerDismissed: (v: boolean) => void;
  unclassifiedCount: number;
}

export function CaseListFilters(p: CaseListFiltersProps) {
  return (
    <>
      <section className="bg-surface border border-border rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
            <span className="material-symbols-outlined text-[18px] text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">search</span>
            <input
              type="text"
              value={p.keyword}
              onChange={(e) => p.setKeyword(e.target.value)}
              placeholder="搜尋案號、區域、描述或承攬商..."
              className="h-10 pl-9 pr-8 rounded-lg border border-border bg-surface text-sm text-ink w-full placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
            {p.keyword && (
              <button type="button" onClick={() => p.setKeyword("")} aria-label="清除搜尋" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-ink-muted hover:text-ink">
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {p.activeFilterCount > 0 && !p.filtersOpen && (
              <button type="button" onClick={p.clearFilters} className="h-10 px-3 rounded-lg border border-border bg-surface text-ink-muted hover:text-ink hover:bg-surface-muted text-xs font-medium flex items-center gap-1 transition-colors">
                <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                <span>重設篩選</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => p.setFiltersOpen((v) => !v)}
              aria-expanded={p.filtersOpen}
              className={`h-10 px-3.5 rounded-lg border text-sm font-medium flex items-center gap-1.5 transition-colors ${
                p.filtersOpen || p.activeFilterCount > 0 ? "border-primary bg-primary-light/60 text-primary font-semibold" : "border-border bg-surface text-ink hover:bg-surface-muted"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">tune</span>
              <span>篩選</span>
              {p.activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-white text-[11px] font-semibold font-mono-num">{p.activeFilterCount}</span>
              )}
              <span className="material-symbols-outlined text-[18px]">{p.filtersOpen ? "expand_less" : "expand_more"}</span>
            </button>
          </div>
        </div>

        {p.filtersOpen && (
          <div className="pt-3 border-t border-border space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
              <StitchSelect ariaLabel="狀態" prefix="狀態" value={p.status} onChange={p.setStatus} options={[{ value: "", label: "全部" }, ...Object.entries(STATUS_META).map(([k, v]) => ({ value: k, label: v.label }))]} />
              <StitchSelect ariaLabel="工種" prefix="工種" value={p.trade} onChange={p.setTrade} options={[{ value: "", label: "全部" }, ...["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"].map((t) => ({ value: t, label: t }))]} />
              <StitchSelect ariaLabel="現象" prefix="現象" value={p.symptom} onChange={p.setSymptom} options={[{ value: "", label: "全部" }, ...["漏水", "功能異常", "破損", "收尾整理不良", "未施作／遺漏", "其他"].map((s) => ({ value: s, label: s }))]} />
              <StitchSelect
                ariaLabel="承攬商"
                prefix="承攬商"
                value={p.contractor}
                onChange={p.setContractor}
                options={[{ value: "", label: "全部" }, ...p.contractorOptions.map((item) => ({ value: item, label: item })), ...(p.hasUnassignedContractor ? [{ value: UNASSIGNED_CONTRACTOR, label: "未指定承攬商" }] : [])]}
              />
              <StitchSelect ariaLabel="優先級" prefix="優先級" value={p.priority} onChange={p.setPriority} options={[{ value: "", label: "全部" }, { value: "急", label: "急" }, { value: "一般", label: "一般" }, { value: "低", label: "低" }]} />
              <StitchSelect ariaLabel="負責工程師" prefix="工程師" value={p.engineer} onChange={p.setEngineer} options={[{ value: "", label: "全部" }, ...p.engineerOptions.map((eng) => ({ value: eng, label: eng }))]} />
              <StitchSelect
                ariaLabel="點交批次"
                prefix="點交批次"
                value={p.handoverId}
                onChange={p.setHandoverId}
                options={[{ value: "", label: "全部" }, { value: "__any__", label: "所有點交批次" }, ...p.handovers.map((h) => ({ value: h.id, label: `${h.name}${h.planned_date ? ` (${String(h.planned_date).slice(0, 10)})` : ""}` }))]}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-ink-muted mr-1">快速篩選：</span>
                {[
                  { active: p.emergencyOnly, toggle: () => p.setEmergencyOnly((v) => !v), icon: "flag", iconClass: "text-danger", label: "僅緊急" },
                  { active: p.overdueOnly, toggle: () => p.setOverdueOnly((v) => !v), icon: "schedule", iconClass: "text-danger", label: "僅逾期" },
                  { active: p.blockedOnly, toggle: () => p.setBlockedOnly((v) => !v), icon: "block", iconClass: "text-warning", label: "僅卡關中" },
                  { active: p.unclassifiedOnly, toggle: () => p.setUnclassifiedOnly((v) => !v), icon: "category", iconClass: "text-ink-muted", label: "僅未分類" },
                  { active: p.hideExternallyClosed, toggle: () => p.setHideExternallyClosed((v) => !v), icon: "visibility_off", iconClass: "text-ink-muted", label: "隱藏外部結案" },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={chip.toggle}
                    className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                      chip.active ? "bg-primary-light border-primary text-primary font-semibold" : "border-border bg-surface text-ink-muted hover:bg-surface-muted"
                    }`}
                  >
                    <span className={`material-symbols-outlined text-[16px] ${chip.iconClass}`}>{chip.icon}</span>
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={p.clearFilters} className="h-8 px-3 rounded-lg border border-primary bg-surface text-primary hover:bg-primary-light/50 text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0">
                <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                <span>重設篩選</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {!p.bannerDismissed && p.unclassifiedCount > 0 && (
        <div className="bg-warning-bg/60 border-l-4 border-warning rounded-r-lg px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[20px] text-warning shrink-0">info</span>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-sm font-bold font-mono-num text-warning">未分類 {p.unclassifiedCount} 件</span>
              <span className="text-xs text-ink-muted">目前有 {p.unclassifiedCount} 件案件尚未完成工種與原因歸類，可開啟篩選點選「僅未分類」快速檢視。</span>
            </div>
          </div>
          <button type="button" aria-label="關閉提示" onClick={() => p.setBannerDismissed(true)} className="p-1 rounded-lg text-warning hover:bg-warning-bg transition-colors">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
      )}
    </>
  );
}
