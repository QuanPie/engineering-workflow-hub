import { Link } from "react-router-dom";
import { HandoverBatchBanner } from "../components/handover/HandoverBatchBanner";
import { CaseListFilters } from "../components/CaseListFilters";
import { CaseListModals } from "../components/CaseListModals";
import { CaseListTable } from "../components/CaseListTable";
import { RefreshButton } from "../components/RefreshButton";
import { PAGE_SIZE, useCaseList } from "../hooks/useCaseList";

export default function CaseList() {
  const s = useCaseList();
  const startIdx = s.filtered.length === 0 ? 0 : (s.page - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(s.page * PAGE_SIZE, s.filtered.length);
  const selectedHandover = s.handoverId ? s.handovers.find((h) => h.id === s.handoverId) : undefined;

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[22px] leading-[30px] font-bold text-ink">Case 清單</h1>
          <span className="text-[13px] text-ink-muted font-mono-num">
            共 {s.filtered.length} 筆案件（顯示 {startIdx}–{endIdx} 筆）
          </span>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={s.reload} className="h-10" />
          <button
            type="button"
            onClick={() => s.setShowHandoverManager(true)}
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

      {s.toast && (
        <div role="status" className="fixed top-4 right-4 z-50 max-w-sm bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">check_circle</span>
            <span className="truncate">{s.toast}</span>
          </div>
          <button type="button" onClick={() => s.setToast(null)} className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0" aria-label="關閉">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {s.error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-lg px-4 py-2.5 text-sm">
          載入失敗：{s.error}
        </div>
      )}

      <CaseListFilters
        keyword={s.keyword} setKeyword={s.setKeyword}
        filtersOpen={s.filtersOpen} setFiltersOpen={s.setFiltersOpen}
        activeFilterCount={s.activeFilterCount} clearFilters={s.clearFilters}
        status={s.status} setStatus={s.setStatus}
        trade={s.trade} setTrade={s.setTrade}
        symptom={s.symptom} setSymptom={s.setSymptom}
        contractor={s.contractor} setContractor={s.setContractor}
        contractorOptions={s.contractorOptions} hasUnassignedContractor={s.hasUnassignedContractor}
        priority={s.priority} setPriority={s.setPriority}
        engineer={s.engineer} setEngineer={s.setEngineer} engineerOptions={s.engineerOptions}
        handoverId={s.handoverId} setHandoverId={s.setHandoverId} handovers={s.handovers}
        emergencyOnly={s.emergencyOnly} setEmergencyOnly={s.setEmergencyOnly}
        overdueOnly={s.overdueOnly} setOverdueOnly={s.setOverdueOnly}
        blockedOnly={s.blockedOnly} setBlockedOnly={s.setBlockedOnly}
        unclassifiedOnly={s.unclassifiedOnly} setUnclassifiedOnly={s.setUnclassifiedOnly}
        hideExternallyClosed={s.hideExternallyClosed} setHideExternallyClosed={s.setHideExternallyClosed}
        bannerDismissed={s.bannerDismissed} setBannerDismissed={s.setBannerDismissed}
        unclassifiedCount={s.unclassifiedCount}
      />

      {selectedHandover && (
        <HandoverBatchBanner
          handover={selectedHandover}
          onEdit={() => s.setShowHandoverManager(true)}
          onRecordResult={() => s.setResultHandoverId(s.handoverId)}
          onClear={() => {
            s.setHandoverId("");
            const next = new URLSearchParams(s.searchParams);
            next.delete("handoverId");
            s.setSearchParams(next);
          }}
        />
      )}

      <CaseListTable
        paged={s.paged} today={s.today} selectedIds={s.selectedIds}
        contractorNameMap={s.contractorNameMap}
        toggleSelectAll={s.toggleSelectAll} toggleRow={s.toggleRow}
        page={s.page} totalPages={s.totalPages} setPage={s.setPage}
        handoverId={s.handoverId} handovers={s.handovers}
        addingToHandover={s.addingToHandover}
        onOpenAddToHandover={() => { s.setTargetHandoverId(""); s.setShowAddToHandover(true); }}
        onOpenRemoveFromHandover={() => s.setShowRemoveFromHandover(true)}
        onClearSelection={() => s.setSelectedIds(new Set())}
      />

      <CaseListModals
        cases={s.cases} setCases={s.setCases}
        handovers={s.handovers} setHandovers={s.setHandovers}
        handoverId={s.handoverId} selectedIds={s.selectedIds} setSelectedIds={s.setSelectedIds}
        today={s.today} setToast={s.setToast} setError={s.setError}
        showAddToHandover={s.showAddToHandover} setShowAddToHandover={s.setShowAddToHandover}
        targetHandoverId={s.targetHandoverId} setTargetHandoverId={s.setTargetHandoverId}
        addingToHandover={s.addingToHandover} setAddingToHandover={s.setAddingToHandover}
        showCreateHandover={s.showCreateHandover} setShowCreateHandover={s.setShowCreateHandover}
        newHandoverName={s.newHandoverName} setNewHandoverName={s.setNewHandoverName}
        newHandoverDate={s.newHandoverDate} setNewHandoverDate={s.setNewHandoverDate}
        confirmingHandover={s.confirmingHandover} setConfirmingHandover={s.setConfirmingHandover}
        creatingHandover={s.creatingHandover} setCreatingHandover={s.setCreatingHandover}
        locations={s.locations} selectedLocationIds={s.selectedLocationIds} setSelectedLocationIds={s.setSelectedLocationIds}
        candidates={s.candidates} selectedCandidateIds={s.selectedCandidateIds} setSelectedCandidateIds={s.setSelectedCandidateIds}
        candidateLoading={s.candidateLoading}
        showRemoveFromHandover={s.showRemoveFromHandover} setShowRemoveFromHandover={s.setShowRemoveFromHandover}
        resultHandoverId={s.resultHandoverId} setResultHandoverId={s.setResultHandoverId}
        showHandoverManager={s.showHandoverManager} setShowHandoverManager={s.setShowHandoverManager}
      />
    </div>
  );
}
