import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { listLocations, updateEvidenceLink } from "../api";
import { AlertToast } from "../components/AlertToast";
import { CaseActionCard } from "../components/CaseActionCard";
import { CaseAuditTimeline } from "../components/CaseAuditTimeline";
import { CaseDetailActionBar } from "../components/CaseDetailActionBar";
import { CaseDetailModals } from "../components/CaseDetailModals";
import { CaseHeaderBar } from "../components/CaseHeaderBar";
import { ErrorState, LoadingState } from "../components/PageState";
import { CaseInfoCard } from "../components/CaseInfoCard";
import { CasePhotosSection } from "../components/CasePhotosSection";
import { CaseProgressUpdates } from "../components/CaseProgressUpdates";
import { CaseStageActionsSheet } from "../components/CaseStageActionsSheet";
import { CaseWorkflowPipeline } from "../components/CaseWorkflowPipeline";
import { PhotoAnnotator } from "../components/PhotoAnnotator";
import { PHASE_LABEL, STATUS_LABEL, STATUS_STYLE } from "../constants/caseDetail";
import { useCaseDetail } from "../hooks/useCaseDetail";
import { useCaseStageActions } from "../hooks/useCaseStageActions";
import { useI18n } from "../i18n";

const COMPLETION_TOAST_PATTERNS = [
  "已完成主管確認簽核",
  "已完成內部結案",
  "已退回",
  "已登記卡關",
  "已結束卡關",
  "已登記點交未過",
  "點交通過",
  "已合併重複案件",
  "已作廢此案件",
];

function isStageCompletionMessage(msg: string | null): boolean {
  if (!msg) return false;
  return COMPLETION_TOAST_PATTERNS.some((pattern) => msg.includes(pattern));
}

export default function CaseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useI18n();
  const vm = useCaseDetail(id);
  const c = vm.c;
  const [stageSheetOpen, setStageSheetOpen] = useState(false);
  const [photosHighlighted, setPhotosHighlighted] = useState(false);
  const [missingPhotoToastOpen, setMissingPhotoToastOpen] = useState(false);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const handleReturnToList = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === "number" && idx > 0) {
      navigate(-1);
      return;
    }
    navigate(vm.isPM ? "/cases" : "/tasks", { replace: true });
  }, [navigate, vm.isPM]);

  const handleMissingEvidence = useCallback(() => {
    const el = document.getElementById("case-photos-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setPhotosHighlighted(true);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => setPhotosHighlighted(false), 1500);
    setMissingPhotoToastOpen(true);
  }, []);

  const stageHandlers = useMemo(
    () => ({
      onOpenAssign: () => vm.setShowAssign(true),
      onOpenReject: (mode: "void" | "return") => {
        vm.setRejectMode(mode);
        vm.setRejectReason("");
      },
      onOpenMerge: () => vm.setShowMerge(true),
      onOpenBlocker: () => vm.setShowBlocker(true),
      onEndBlocker: (b: (typeof vm.activeBlockers)[number]) => vm.setEndBlockerTarget(b),
      onEditProcessing: () => {
        if (!c) return;
        vm.setEditEngineerId(c.responsible_engineer_id ?? "");
        vm.setEditContractorPartyId(c.contractor_party_id ?? "");
        vm.setEditContractorContactId((c.contractor_contact_id ?? "").replace(/[（）()]/g, "").trim());
        vm.setEditContractorUserId(c.contractor_user_id ?? "");
        vm.setEditDueDate(c.due_date ? String(c.due_date).slice(0, 10) : "");
        vm.setEditingProcessing(true);
      },
      onNavigateSubmit: () => {
        if (c) navigate(`/cases/${c.id}/submit`);
      },
      onMissingEvidence: handleMissingEvidence,
      onOpenReturn: () => vm.setShowReturn(true),
      onOpenInternalClose: () => vm.setShowInternalClose(true),
      onOpenHandover: (mode: "pass" | "fail") => vm.setHandoverMode(mode),
      onNavigateHandoverTab: () => navigate("/cases?tab=handover"),
    }),
    [c, navigate, handleMissingEvidence, vm],
  );

  const stageActions = useCaseStageActions({
    caseData: c,
    isPM: vm.isPM,
    canEditFieldWork: vm.canEditFieldWork,
    isTerminal: vm.isTerminal,
    isInternalSelfClose: vm.isInternalSelfClose,
    activeBlockers: vm.activeBlockers,
    hasAfterGate: vm.hasAfterGate,
    readyToSubmit: vm.readyToSubmit,
    missingAfterPhotoLabel: t("caseDetail.missingAfterPhotoCta"),
    defaultSheetTitle: t("caseDetail.stageExceptionTitle"),
    handlers: stageHandlers,
  });

  if (vm.error && !c) {
    return <ErrorState message={vm.error} onRetry={vm.load} />;
  }
  if (!c) {
    return <LoadingState />;
  }

  const showReturnActionInToast = isStageCompletionMessage(vm.msg);

  return (
    <div className="space-y-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10">
      {/* Sticky Top Bar（精簡：僅留案號、狀態、可見範圍與匯出） */}
      <CaseHeaderBar
        caseData={c}
        isPM={vm.isPM}
        isHardTerminal={vm.isHardTerminal}
        activeBlockersCount={vm.activeBlockers.length}
        busy={vm.busy}
        statusLabel={STATUS_LABEL}
        statusStyle={STATUS_STYLE}
        onBusyChange={vm.setBusy}
        onError={vm.setError}
        onMessage={vm.setMsg}
        onReload={vm.load}
        onToggleVisibility={vm.handleToggleVisibility}
      />

      {/* 頂部整合模組：關卡流程 Pipeline + 關卡驅動行動卡 */}
      <section className="bg-surface border border-border/80 rounded-3xl p-4 sm:p-5 space-y-3 apple-shadow-card">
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

      {/* 浮動操作提示（預設 2.8 秒自動關閉，亦可手動關閉） */}
      <AlertToast
        open={Boolean(vm.msg)}
        title={showReturnActionInToast ? t("caseDetail.actionDoneReturn") : "操作完成"}
        message={vm.msg ?? ""}
        tone="success"
        position="top-right"
        action={
          showReturnActionInToast
            ? { label: t("caseDetail.backToList"), onClick: handleReturnToList }
            : undefined
        }
        onClose={() => vm.setMsg(null)}
      />
      <AlertToast
        open={missingPhotoToastOpen}
        message={t("caseDetail.missingAfterPhotoToast")}
        tone="info"
        position="top-right"
        onClose={() => setMissingPhotoToastOpen(false)}
      />
      <AlertToast
        open={Boolean(vm.error)}
        title="操作失敗"
        message={vm.error ?? ""}
        tone="error"
        position="top-right"
        onClose={() => vm.setError(null)}
      />

      {vm.returnDecision && (
        <div className="bg-warning-bg/70 border-l-4 border-warning rounded-r-2xl p-4 text-sm">
          <div className="font-bold text-warning">
            曾退回重做（Rework）— <span className="font-mono-num">{vm.returnDecision.decided_at}</span>
          </div>
          <div className="text-ink mt-1">
            原因：{vm.returnDecision.rework_reason ?? "-"}｜說明：{vm.returnDecision.reason ?? "-"}
          </div>
        </div>
      )}

      {/* Main Split Layout (Stitch D4: Left 58% Content & Photos / Right 42% Processing & Logs) */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* 左欄：內容、位置、現場照片、進度紀錄 */}
        <section className="w-full lg:w-[58%] flex flex-col gap-4">
          <CaseInfoCard
            caseData={c}
            contractors={vm.contractors}
            canEditInfo={vm.canEditInfo}
            isTerminal={vm.isTerminal}
            dueDiffDays={vm.dueDiffDays}
            waitingVerifyDays={vm.waitingVerifyDays}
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
              vm.setEditContractorUserId(c.contractor_user_id ?? "");
              vm.setEditDueDate(c.due_date ? String(c.due_date).slice(0, 10) : "");
              vm.setEditingProcessing(true);
            }}
          />

          <CasePhotosSection
            activeEvidences={vm.activeEvidences}
            phaseLabel={PHASE_LABEL}
            defaultLocation={c.primary_location_name ?? c.location_detail ?? ""}
            canEditInfo={vm.canEditInfo}
            canUploadPhoto={vm.canUploadPhoto}
            highlighted={photosHighlighted}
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
            onWhiteboardUpdated={() => {
              vm.setMsg("已更新電子小白板");
              vm.load();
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

        {/* 右欄：一句話進度紀錄、案件進程與稽核軌跡 */}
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

      <CaseDetailActionBar
        primaryAction={stageActions.primaryAction}
        secondaryActions={stageActions.secondaryActions}
        hasRemainingAction={stageActions.hasRemainingAction}
        onReturnToList={handleReturnToList}
        onOpenSheet={() => setStageSheetOpen(true)}
      />

      <CaseStageActionsSheet
        open={stageSheetOpen}
        title={stageActions.stageTitle}
        actions={stageActions.secondaryActions}
        onClose={() => setStageSheetOpen(false)}
      />
    </div>
  );
}
