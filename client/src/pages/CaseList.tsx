import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { downloadBlob, exportWeeklyPdfBlob, openBlobInNewTab } from "../api";
import { AlertToast } from "../components/AlertToast";
import { HandoverBatchBanner } from "../components/handover/HandoverBatchBanner";
import { CaseListFilters } from "../components/CaseListFilters";
import { CaseListModals } from "../components/CaseListModals";
import { CaseListTable } from "../components/CaseListTable";
import { RefreshButton } from "../components/RefreshButton";
import { PAGE_SIZE, useCaseList } from "../hooks/useCaseList";
import { useI18n } from "../i18n";
import { taipeiToday } from "../utils/date";

export default function CaseList() {
  const navigate = useNavigate();
  const s = useCaseList();
  const { t } = useI18n();
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleExportWeekly = async (ids: string[]) => {
    const targetIds = ids.slice(0, 100);
    if (targetIds.length === 0) return;
    const previewTab = window.open("about:blank", "_blank");
    setExportingPdf(true);
    s.setError(null);
    try {
      const blob = await exportWeeklyPdfBlob({ case_ids: targetIds });
      const ok = openBlobInNewTab(blob, previewTab);
      if (!ok) {
        if (previewTab && !previewTab.closed) previewTab.close();
        downloadBlob(blob, `weekly-report-${taipeiToday()}.pdf`);
        s.setToast(t("pdf.weeklyExportSuccess"));
      }
    } catch (err) {
      if (previewTab && !previewTab.closed) previewTab.close();
      s.setError(err instanceof Error ? err.message : t("pdf.exportFailed"));
    } finally {
      setExportingPdf(false);
    }
  };
  const startIdx = s.filtered.length === 0 ? 0 : (s.page - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(s.page * PAGE_SIZE, s.filtered.length);
  const selectedHandover = s.handoverId ? s.handovers.find((h) => h.id === s.handoverId) : undefined;

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[22px] leading-[30px] font-bold tracking-[-0.022em] text-ink">Case 清單</h1>
          <span className="text-[13px] text-ink-muted font-mono-num">
            共 {s.filtered.length} 筆案件（顯示 {startIdx}–{endIdx} 筆）
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={s.reload} className="min-h-10 whitespace-nowrap" />
          <button
            type="button"
            disabled={exportingPdf || s.filtered.length === 0}
            onClick={() => handleExportWeekly(s.filtered.map((c) => c.id))}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">picture_as_pdf</span>
            <span>{exportingPdf ? t("pdf.exporting") : t("pdf.weeklyBtn")}</span>
          </button>
          <Link
            to="/handovers"
            className="group inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-2xl border border-primary/30 bg-primary-light/50 hover:bg-primary-light text-primary text-sm font-semibold whitespace-nowrap transition-colors"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0">inventory_2</span>
            <span>編輯點交批次</span>
            <span className="material-symbols-outlined text-[16px] shrink-0 transition-transform duration-150 group-hover:translate-x-0.5">arrow_forward</span>
          </Link>
          <Link
            to="/report"
            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold whitespace-nowrap transition-[background-color,transform] apple-ease active:scale-[0.98]"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0">add</span>
            <span>快速回報</span>
          </Link>
        </div>
      </div>

      <AlertToast
        open={Boolean(s.toast)}
        title="操作完成"
        message={s.toast ?? ""}
        tone="success"
        position="top-right"
        onClose={() => s.setToast(null)}
      />

      {s.error && (
        <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-4 py-2.5 text-sm">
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
          onEdit={() => navigate("/handovers")}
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
        onExportWeeklyPdf={() => handleExportWeekly(Array.from(s.selectedIds))}
        exportingPdf={exportingPdf}
        onClearSelection={() => s.setSelectedIds(new Set())}
        sortKey={s.sortKey}
        sortDir={s.sortDir}
        onToggleSort={s.toggleSort}
      />

      <CaseListModals
        cases={s.cases} setCases={s.setCases}
        handovers={s.handovers} setHandovers={s.setHandovers}
        handoverId={s.handoverId} selectedIds={s.selectedIds} setSelectedIds={s.setSelectedIds}
        setToast={s.setToast} setError={s.setError}
        showAddToHandover={s.showAddToHandover} setShowAddToHandover={s.setShowAddToHandover}
        targetHandoverId={s.targetHandoverId} setTargetHandoverId={s.setTargetHandoverId}
        addingToHandover={s.addingToHandover} setAddingToHandover={s.setAddingToHandover}
        showRemoveFromHandover={s.showRemoveFromHandover} setShowRemoveFromHandover={s.setShowRemoveFromHandover}
        resultHandoverId={s.resultHandoverId} setResultHandoverId={s.setResultHandoverId}
      />
    </div>
  );
}
