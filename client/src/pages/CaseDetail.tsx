import { useNavigate, useParams } from "react-router-dom";
import { listLocations, updateEvidenceLink } from "../api";
import { CaseActionCard } from "../components/CaseActionCard";
import { CaseAuditTimeline } from "../components/CaseAuditTimeline";
import { CaseDetailModals } from "../components/CaseDetailModals";
import { CaseHeaderBar } from "../components/CaseHeaderBar";
import { CaseInfoCard } from "../components/CaseInfoCard";
import { CaseMobileActionBar } from "../components/CaseMobileActionBar";
import { CasePhotosSection } from "../components/CasePhotosSection";
import { CaseProgressUpdates } from "../components/CaseProgressUpdates";
import { CaseWorkflowPipeline } from "../components/CaseWorkflowPipeline";
import { PhotoAnnotator } from "../components/PhotoAnnotator";
import { PHASE_LABEL, STATUS_LABEL, STATUS_STYLE } from "../constants/caseDetail";
import { useCaseDetail } from "../hooks/useCaseDetail";

export default function CaseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const vm = useCaseDetail(id);
  const c = vm.c;

  if (vm.error && !c) {
    return (
      <div className="p-6 bg-danger-bg border border-danger/30 text-danger rounded-xl">
        載入失敗：{vm.error}
      </div>
    );
  }
  if (!c) {
    return <div className="p-6 text-ink-muted">載入中...</div>;
  }

  return (
    <div className="space-y-5 pb-36 md:pb-20">
      {/* Sticky Top Bar（精簡：僅留案號、狀態、可見範圍與匯出） */}
      <CaseHeaderBar
        caseData={c}
        isPM={vm.isPM}
        isHardTerminal={vm.isHardTerminal}
        activeBlockersCount={vm.activeBlockers.length}
        busy={vm.busy}
        statusLabel={STATUS_LABEL}
        statusStyle={STATUS_STYLE}
        onError={vm.setError}
        onToggleVisibility={vm.handleToggleVisibility}
        onOpenHandoverManager={vm.openHandoverManager}
      />

      {/* 頂部整合模組：關卡流程 Pipeline + 關卡驅動行動卡 */}
      <section className="bg-surface border border-border rounded-xl p-4 shadow-sm space-y-3">
        <CaseWorkflowPipeline
          caseData={c}
          activeBlockers={vm.activeBlockers}
          returnDecision={vm.returnDecision}
          isInternalSelfClose={vm.isInternalSelfClose}
        />

        <CaseActionCard
          caseData={c}
          isPM={vm.isPM}
          canEditFieldWork={vm.canEditFieldWork}
          busy={vm.busy}
          isTerminal={vm.isTerminal}
          isInternalSelfClose={vm.isInternalSelfClose}
          activeBlockers={vm.activeBlockers}
          hasBeforeGate={vm.hasBeforeGate}
          hasAfterGate={vm.hasAfterGate}
          readyToSubmit={vm.readyToSubmit}
          onOpenReject={(mode) => {
            vm.setRejectMode(mode);
            vm.setRejectReason("");
          }}
          onOpenMerge={() => vm.setShowMerge(true)}
          onOpenAssign={() => vm.setShowAssign(true)}
          onOpenBlocker={() => vm.setShowBlocker(true)}
          onEndBlocker={(b) => vm.setEndBlockerTarget(b)}
          onEditProcessing={() => {
            vm.setEditEngineerId(c.responsible_engineer_id ?? "");
            vm.setEditContractorPartyId(c.contractor_party_id ?? "");
            vm.setEditContractorContactId((c.contractor_contact_id ?? "").replace(/[（）()]/g, "").trim());
            vm.setEditDueDate(c.due_date ? String(c.due_date).slice(0, 10) : "");
            vm.setEditingProcessing(true);
          }}
          onNavigateSubmit={() => navigate(`/cases/${c.id}/submit`)}
          onOpenReturn={() => vm.setShowReturn(true)}
          onOpenInternalClose={() => vm.setShowInternalClose(true)}
          onOpenHandover={(mode) => vm.setHandoverMode(mode)}
          onNavigateHandoverTab={() => navigate("/cases?tab=handover")}
        />
      </section>

      {/* 浮動操作提示 Dialog（30 秒自動清除，亦可手動關閉） */}
      {(vm.msg || vm.error) && (
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
          {vm.msg && (
            <div
              role="status"
              className="pointer-events-auto bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
            >
              <span className="material-symbols-outlined text-success !text-[20px] shrink-0 mt-0.5">
                check_circle
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-success">{vm.msg}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">30 秒後自動關閉</div>
              </div>
              <button
                type="button"
                onClick={() => vm.setMsg(null)}
                aria-label="關閉提示"
                className="text-ink-muted hover:text-ink p-0.5 shrink-0"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </div>
          )}
          {vm.error && (
            <div
              role="alert"
              className="pointer-events-auto bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
            >
              <span className="material-symbols-outlined text-danger !text-[20px] shrink-0 mt-0.5">
                error
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-danger">{vm.error}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">30 秒後自動關閉</div>
              </div>
              <button
                type="button"
                onClick={() => vm.setError(null)}
                aria-label="關閉錯誤"
                className="text-ink-muted hover:text-ink p-0.5 shrink-0"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </div>
          )}
        </div>
      )}

      {vm.returnDecision && (
        <div className="bg-warning-bg/70 border-l-4 border-warning rounded-r-xl p-4 text-sm">
          <div className="font-bold text-warning">
            曾退回重做（Rework）— <span className="font-mono-num">{vm.returnDecision.decided_at}</span>
          </div>
          <div className="text-ink mt-1">
            原因：{vm.returnDecision.rework_reason ?? "-"}｜說明：{vm.returnDecision.reason ?? "-"}
          </div>
        </div>
      )}

      {/* Main Split Layout (Stitch D4: Left 58% Content & Photos / Right 42% Processing & Logs) */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* 左欄：內容、位置、現場照片、進度紀錄 */}
        <section className="w-full lg:w-[58%] flex flex-col gap-4">
          <CaseInfoCard
            caseData={c}
            contractors={vm.contractors}
            canEditInfo={vm.canEditInfo}
            isTerminal={vm.isTerminal}
            dueDiffDays={vm.dueDiffDays}
            daysSinceReported={vm.daysSinceReported}
            activeBlockersCount={vm.activeBlockers.length}
            onEditLocation={() => {
              const primaryLoc = c.locations?.find((l) => l.is_primary) ?? c.locations?.[0] ?? null;
              vm.setEditLocationId(primaryLoc?.location_id ?? "");
              vm.setEditLocationDetail(c.location_detail ?? "");
              vm.setLocQuery("");
              vm.setEditingLocation(true);
              if (vm.allLocations.length === 0) {
                listLocations()
                  .then((locs) => {
                    vm.setAllLocations(locs);
                    if (!primaryLoc?.location_id && c.primary_location_name) {
                      const matched = locs.find(
                        (l) =>
                          l.name === c.primary_location_name ||
                          `${l.drawing_code ?? ""} ${l.name}`.trim() === c.primary_location_name,
                      );
                      if (matched) vm.setEditLocationId(matched.id);
                    }
                  })
                  .catch(() => {});
              } else if (!primaryLoc?.location_id && c.primary_location_name) {
                const matched = vm.allLocations.find(
                  (l) =>
                    l.name === c.primary_location_name ||
                    `${l.drawing_code ?? ""} ${l.name}`.trim() === c.primary_location_name,
                );
                if (matched) vm.setEditLocationId(matched.id);
              }
            }}
            onEditProblem={() => {
              vm.setEditDesc(c.description ?? "");
              vm.setEditMethod(c.improvement_method ?? "");
              vm.setEditRemark(c.remark ?? "");
              vm.setEditTrade(c.trade_id ?? "");
              vm.setEditSymptom(c.symptom_id ?? "");
              vm.setEditCause(c.cause_id ?? "");
              vm.setEditReporterParty(c.reporter_party_id ?? "我方");
              vm.setEditPriority(c.priority ?? "general");
              vm.setEditingProblem(true);
            }}
            onEditProcessing={() => {
              vm.setEditEngineerId(c.responsible_engineer_id ?? "");
              vm.setEditContractorPartyId(c.contractor_party_id ?? "");
              vm.setEditContractorContactId((c.contractor_contact_id ?? "").replace(/[（）()]/g, "").trim());
              vm.setEditDueDate(c.due_date ? String(c.due_date).slice(0, 10) : "");
              vm.setEditingProcessing(true);
            }}
          />

          <CasePhotosSection
            activeEvidences={vm.activeEvidences}
            phaseLabel={PHASE_LABEL}
            canEditInfo={vm.canEditInfo}
            canUploadPhoto={vm.canUploadPhoto}
            onOpenUpload={() => vm.setShowUploadModal(true)}
            onSelectLightbox={vm.setLightboxPhoto}
            onToggleRepresentative={async (ev) => {
              await updateEvidenceLink(ev.id, {
                case_id: c.id,
                is_representative: !ev.is_representative,
              });
              vm.load();
            }}
            onRequestPhotoAction={(ev) => {
              vm.setPhotoActionTarget(ev);
              vm.setPhotoActionMode("unlink");
              vm.setPhotoActionReason("");
            }}
          />

          {vm.annotatingUpload && vm.uploadPreviewUrl && (
            <PhotoAnnotator
              open={true}
              imageUrl={vm.uploadPreviewUrl}
              initialData={vm.uploadAnnotation}
              defaultLocationCode={c.primary_location_name ?? c.case_no}
              onCancel={() => vm.setAnnotatingUpload(false)}
              onSave={async (data) => {
                vm.setUploadAnnotation(data);
                if (data.annotatedDataUrl) {
                  vm.setUploadPreviewUrl(data.annotatedDataUrl);
                  try {
                    const res = await fetch(data.annotatedDataUrl);
                    const blob = await res.blob();
                    const baseName = (vm.uploadFile?.name || "annotated.jpg").replace(/\.[^.]+$/, "");
                    vm.setUploadFile(new File([blob], `${baseName}_annotated.jpg`, { type: "image/jpeg" }));
                  } catch {
                    /* keep original file */
                  }
                }
                vm.setAnnotatingUpload(false);
              }}
            />
          )}
        </section>

        {/* 右欄：進度紀錄、案件進程與稽核軌跡 */}
        <aside className="w-full lg:w-[42%] flex flex-col gap-4">
          <CaseProgressUpdates
            updates={c.updates ?? []}
            canEditFieldWork={vm.canEditFieldWork}
            updateBody={vm.updateBody}
            onUpdateBodyChange={vm.setUpdateBody}
            onSubmit={vm.handleAddUpdate}
            busy={vm.busy}
          />

          <CaseAuditTimeline
            caseData={c}
            activeBlockers={vm.activeBlockers}
            isInternalSelfClose={vm.isInternalSelfClose}
            statusLabel={STATUS_LABEL}
          />
        </aside>
      </div>

      <CaseDetailModals vm={vm} />

      <CaseMobileActionBar
        caseData={c}
        isPM={vm.isPM}
        canEditFieldWork={vm.canEditFieldWork}
        isTerminal={vm.isTerminal}
        isInternalSelfClose={vm.isInternalSelfClose}
        activeBlockers={vm.activeBlockers}
        onOpenTriageChoice={() => vm.setShowTriageChoice(true)}
        onOpenReturn={() => vm.setShowReturn(true)}
        onOpenInternalClose={() => vm.setShowInternalClose(true)}
        onOpenHandover={(mode) => vm.setHandoverMode(mode)}
        onOpenBlocker={() => vm.setShowBlocker(true)}
        onEndBlocker={(b) => vm.setEndBlockerTarget(b)}
        onNavigateSubmit={() => navigate(`/cases/${c.id}/submit`)}
      />
    </div>
  );
}
