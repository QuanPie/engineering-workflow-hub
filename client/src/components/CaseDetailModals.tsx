import {
  attachCaseLocation,
  patchCase,
  unlinkEvidence,
  voidEvidence,
} from "../api";
import {
  BLOCKER_REASONS,
  CAUSES,
  PHASE_LABEL,
  REWORK_REASONS,
  STATUS_LABEL,
  SYMPTOMS,
  TRADES,
} from "../constants/caseDetail";
import type { useCaseDetail } from "../hooks/useCaseDetail";
import { CaseBlockerModal } from "./CaseBlockerModal";
import { CaseDispatchModal } from "./CaseDispatchModal";
import { CaseEditLocationModal } from "./CaseEditLocationModal";
import { CaseEditProblemModal } from "./CaseEditProblemModal";
import { CaseEditProcessingModal } from "./CaseEditProcessingModal";
import { CaseHandoverModal } from "./CaseHandoverModal";
import { CaseInternalCloseModal } from "./CaseInternalCloseModal";
import { CaseLightboxModal } from "./CaseLightboxModal";
import { CaseMergeModal } from "./CaseMergeModal";
import { CasePhotoActionModal } from "./CasePhotoActionModal";
import { CaseRejectModal } from "./CaseRejectModal";
import { CaseReturnModal } from "./CaseReturnModal";
import { CaseTriageChoiceModal } from "./CaseTriageChoiceModal";
import { ConfirmDialog } from "./ConfirmDialog";
import { PhotoUploadModal } from "./PhotoUploadModal";

interface CaseDetailModalsProps {
  vm: ReturnType<typeof useCaseDetail>;
}

export function CaseDetailModals({ vm }: CaseDetailModalsProps) {
  const c = vm.c;
  if (!c) return null;

  return (
    <>
      <CaseDispatchModal
        open={vm.showAssign}
        caseId={c.id}
        caseNo={c.case_no}
        canUseAi={vm.isPM}
        status={c.status}
        busy={vm.busy}
        contractors={vm.contractors}
        contractorUsers={vm.contractorUsers}
        trades={TRADES}
        symptoms={SYMPTOMS}
        assignEng={vm.assignEng}
        onAssignEngChange={vm.setAssignEng}
        assignContractor={vm.assignContractor}
        onAssignContractorChange={vm.setAssignContractor}
        assignContractorUser={vm.assignContractorUser}
        onAssignContractorUserChange={vm.setAssignContractorUser}
        assignTrade={vm.assignTrade}
        onAssignTradeChange={vm.setAssignTrade}
        assignSymptom={vm.assignSymptom}
        onAssignSymptomChange={vm.setAssignSymptom}
        assignDue={vm.assignDue}
        onAssignDueChange={vm.setAssignDue}
        assignPriority={vm.assignPriority}
        onAssignPriorityChange={vm.setAssignPriority}
        assignNote={vm.assignNote}
        onAssignNoteChange={vm.setAssignNote}
        onClose={() => vm.setShowAssign(false)}
        onSubmit={vm.handleAssign}
      />

      <CaseReturnModal
        open={vm.showReturn}
        caseNo={c.case_no}
        busy={vm.busy}
        reworkReasons={REWORK_REASONS}
        reworkReason={vm.reworkReason}
        onReworkReasonChange={vm.setReworkReason}
        returnNote={vm.returnNote}
        onReturnNoteChange={vm.setReturnNote}
        onClose={() => vm.setShowReturn(false)}
        onSubmit={vm.handleReturn}
      />

      <CaseBlockerModal
        open={vm.showBlocker}
        caseNo={c.case_no}
        busy={vm.busy}
        blockerReasons={BLOCKER_REASONS}
        blockerReason={vm.blockerReason}
        onBlockerReasonChange={vm.setBlockerReason}
        blockerDate={vm.blockerDate}
        onBlockerDateChange={vm.setBlockerDate}
        blockerNote={vm.blockerNote}
        onBlockerNoteChange={vm.setBlockerNote}
        onClose={() => vm.setShowBlocker(false)}
        onSubmit={vm.handleAddBlocker}
      />

      <CaseEditLocationModal
        open={vm.editingLocation}
        caseNo={c.case_no}
        busy={vm.busy}
        allLocations={vm.allLocations}
        editLocationId={vm.editLocationId}
        onEditLocationIdChange={vm.setEditLocationId}
        editLocationDetail={vm.editLocationDetail}
        onEditLocationDetailChange={vm.setEditLocationDetail}
        onClose={() => vm.setEditingLocation(false)}
        onSave={async () => {
          vm.setBusy(true);
          vm.setError(null);
          try {
            const primaryLoc = c.locations?.find((l) => l.is_primary) ?? c.locations?.[0] ?? null;
            if (vm.editLocationId && vm.editLocationId !== (primaryLoc?.location_id ?? "")) {
              await attachCaseLocation(c.id, { location_id: vm.editLocationId, is_primary: true });
            }
            if (vm.editLocationDetail !== (c.location_detail ?? "")) {
              await patchCase(c.id, { location_detail: vm.editLocationDetail });
            }
            vm.setEditingLocation(false);
            vm.setMsg("已更新位置與區域");
            vm.load();
          } catch (err) {
            vm.setError(String((err as Error)?.message ?? err));
          } finally {
            vm.setBusy(false);
          }
        }}
      />

      <CaseEditProblemModal
        open={vm.editingProblem}
        caseId={c.id}
        caseNo={c.case_no}
        canUseAi={vm.isPM}
        busy={vm.busy}
        trades={TRADES}
        symptoms={SYMPTOMS}
        causes={CAUSES}
        editDesc={vm.editDesc}
        onEditDescChange={vm.setEditDesc}
        editMethod={vm.editMethod}
        onEditMethodChange={vm.setEditMethod}
        editRemark={vm.editRemark}
        onEditRemarkChange={vm.setEditRemark}
        editTrade={vm.editTrade}
        onEditTradeChange={vm.setEditTrade}
        editSymptom={vm.editSymptom}
        onEditSymptomChange={vm.setEditSymptom}
        editCause={vm.editCause}
        onEditCauseChange={vm.setEditCause}
        editReporterParty={vm.editReporterParty}
        onEditReporterPartyChange={vm.setEditReporterParty}
        editPriority={vm.editPriority}
        onEditPriorityChange={vm.setEditPriority}
        onClose={() => vm.setEditingProblem(false)}
        onSave={async () => {
          vm.setBusy(true);
          vm.setError(null);
          try {
            await patchCase(c.id, {
              description: vm.editDesc.trim(),
              improvement_method: vm.editMethod.trim() || null,
              remark: vm.editRemark.trim() || null,
              trade_id: vm.editTrade || null,
              symptom_id: vm.editSymptom || null,
              cause_id: vm.editCause || null,
              reporter_party_id: vm.editReporterParty,
              priority: vm.editPriority,
            });
            vm.setEditingProblem(false);
            vm.setMsg("已更新問題與處置說明");
            vm.load();
          } catch (err) {
            vm.setError(String((err as Error)?.message ?? err));
          } finally {
            vm.setBusy(false);
          }
        }}
      />

      <CaseEditProcessingModal
        open={vm.editingProcessing}
        caseNo={c.case_no}
        busy={vm.busy}
        isPM={vm.isPM}
        contractors={vm.contractors}
        contractorUsers={vm.contractorUsers}
        editEngineerId={vm.editEngineerId}
        onEditEngineerIdChange={vm.setEditEngineerId}
        editContractorPartyId={vm.editContractorPartyId}
        onEditContractorPartyIdChange={vm.setEditContractorPartyId}
        editContractorContactId={vm.editContractorContactId}
        onEditContractorContactIdChange={vm.setEditContractorContactId}
        editContractorUserId={vm.editContractorUserId}
        onEditContractorUserIdChange={vm.setEditContractorUserId}
        editDueDate={vm.editDueDate}
        onEditDueDateChange={vm.setEditDueDate}
        onClose={() => vm.setEditingProcessing(false)}
        onSave={async () => {
          vm.setBusy(true);
          vm.setError(null);
          try {
            await patchCase(c.id, {
              ...(vm.isPM
                ? {
                    responsible_engineer_id: vm.editEngineerId.trim() || null,
                    contractor_user_id: vm.editContractorUserId || null,
                  }
                : {}),
              contractor_party_id: vm.editContractorPartyId.trim() || null,
              contractor_contact_id: vm.editContractorContactId.trim() || null,
              due_date: vm.editDueDate || null,
            });
            vm.setEditingProcessing(false);
            vm.setMsg("已更新處理資訊");
            vm.load();
          } catch (err) {
            vm.setError(String((err as Error)?.message ?? err));
          } finally {
            vm.setBusy(false);
          }
        }}
      />

      <PhotoUploadModal
        open={vm.showUploadModal}
        caseId={c.id}
        caseNo={c.case_no}
        defaultPhase="before"
        locationCode={c.primary_location_name ?? c.case_no}
        onClose={() => vm.setShowUploadModal(false)}
        onUploaded={(ph) => {
          vm.setMsg(`已上傳${PHASE_LABEL[ph]}照片`);
          vm.load();
        }}
        onError={(e) => vm.setError(e)}
      />

      <CasePhotoActionModal
        target={vm.photoActionTarget}
        busy={vm.busy}
        mode={vm.photoActionMode}
        onModeChange={vm.setPhotoActionMode}
        reason={vm.photoActionReason}
        onReasonChange={vm.setPhotoActionReason}
        onClose={() => vm.setPhotoActionTarget(null)}
        onConfirm={async () => {
          if (!vm.photoActionTarget) return;
          vm.setBusy(true);
          vm.setError(null);
          try {
            if (vm.photoActionMode === "void") {
              await voidEvidence(vm.photoActionTarget.id, {
                reason: vm.photoActionReason.trim() || "作廢",
              });
              vm.setMsg("已作廢該照片");
            } else {
              await unlinkEvidence(vm.photoActionTarget.id, {
                case_id: c.id,
              });
              vm.setMsg("已從此案件移除照片關聯");
            }
            vm.setPhotoActionTarget(null);
            vm.load();
          } catch (err) {
            vm.setError(String((err as Error)?.message ?? err));
          } finally {
            vm.setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(vm.endBlockerTarget)}
        title="確認結束此卡關？"
        description={
          vm.endBlockerTarget
            ? `卡關原因：「${vm.endBlockerTarget.reason_category}」。確認障礙已排除並恢復案件正常追蹤？`
            : ""
        }
        confirmLabel="確認結束卡關"
        onCancel={() => vm.setEndBlockerTarget(null)}
        onConfirm={() => {
          if (vm.endBlockerTarget) vm.handleEndBlocker(vm.endBlockerTarget.id);
          vm.setEndBlockerTarget(null);
        }}
      />

      <CaseRejectModal
        rejectMode={vm.rejectMode}
        caseNo={c.case_no}
        busy={vm.busy}
        rejectReason={vm.rejectReason}
        onRejectReasonChange={vm.setRejectReason}
        onClose={() => vm.setRejectMode(null)}
        onSubmit={vm.handleRejectSubmit}
      />

      <CaseInternalCloseModal
        open={vm.showInternalClose}
        caseNo={c.case_no}
        reporterPartyId={c.reporter_party_id}
        busy={vm.busy}
        causes={CAUSES}
        closeCause={vm.closeCause}
        onCloseCauseChange={vm.setCloseCause}
        closeReason={vm.closeReason}
        onCloseReasonChange={vm.setCloseReason}
        onClose={() => vm.setShowInternalClose(false)}
        onSubmit={vm.handleInternalClose}
      />

      <CaseHandoverModal
        handoverMode={vm.handoverMode}
        caseNo={c.case_no}
        busy={vm.busy}
        handoverSigners={vm.handoverSigners}
        reworkReasons={REWORK_REASONS}
        handoverSigner={vm.handoverSigner}
        onHandoverSignerChange={vm.setHandoverSigner}
        handoverDate={vm.handoverDate}
        onHandoverDateChange={vm.setHandoverDate}
        handoverOnBehalf={vm.handoverOnBehalf}
        onHandoverOnBehalfChange={vm.setHandoverOnBehalf}
        handoverFailReason={vm.handoverFailReason}
        onHandoverFailReasonChange={vm.setHandoverFailReason}
        handoverNote={vm.handoverNote}
        onHandoverNoteChange={vm.setHandoverNote}
        onClose={() => vm.setHandoverMode(null)}
        onSubmit={vm.handleHandoverSubmit}
      />

      <CaseMergeModal
        open={vm.showMerge}
        caseNo={c.case_no}
        busy={vm.busy}
        mergeQuery={vm.mergeQuery}
        onMergeQueryChange={vm.setMergeQuery}
        mergeTargetId={vm.mergeTargetId}
        onMergeTargetIdChange={vm.setMergeTargetId}
        loadingCandidates={vm.loadingCandidates}
        mergeSuggestions={vm.mergeSuggestions}
        statusLabel={STATUS_LABEL}
        onClose={() => vm.setShowMerge(false)}
        onSubmit={vm.handleMerge}
      />

      <CaseLightboxModal
        photo={vm.lightboxPhoto}
        phaseLabel={PHASE_LABEL}
        onClose={() => vm.setLightboxPhoto(null)}
      />

      <CaseTriageChoiceModal
        open={vm.showTriageChoice}
        caseNo={c.case_no}
        onClose={() => vm.setShowTriageChoice(false)}
        onApproveAssign={() => {
          vm.setShowTriageChoice(false);
          vm.setShowAssign(true);
        }}
        onRejectReturn={() => {
          vm.setShowTriageChoice(false);
          vm.setRejectMode("return");
          vm.setRejectReason("");
        }}
        onMerge={() => {
          vm.setShowTriageChoice(false);
          vm.setShowMerge(true);
        }}
        onVoid={() => {
          vm.setShowTriageChoice(false);
          vm.setRejectMode("void");
          vm.setRejectReason("");
        }}
      />
    </>
  );
}
