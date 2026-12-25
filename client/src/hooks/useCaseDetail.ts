import { useEffect, useMemo, useRef, useState } from "react";
import {
  addBlocker,
  addUpdate,
  assignCase,
  endBlocker,
  getActor,
  getCase,
  getRole,
  handoverCase,
  internalCloseCase,
  listCases,
  listContractors,
  listContractorUsers,
  listHandovers,
  listHandoverSigners,
  mergeCase,
  patchCase,
  rejectCase,
  returnCase,
  uploadEvidence,
  type AccountUser,
  type ContractorItem,
} from "../api";
import type { PhotoAnnotationData } from "../components/PhotoAnnotator";
import {
  BLOCKER_REASONS,
  CAUSES,
  PHASE_LABEL,
  REWORK_REASONS,
} from "../constants/caseDetail";
import type {
  Case,
  CaseBlockerItem,
  CaseDetail as CaseDetailType,
  EvidenceItem,
  HandoverSummary,
  LocationItem,
} from "../types";
import { useEscapeKey } from "./useEscapeKey";
import { taipeiToday } from "../utils/date";
import { getWaitingVerificationDays, isClosedCaseStatus, isInternalSelfCloseCase } from "../constants/caseStatuses";

function textSimilarity(a: string, b: string): number {
  const norm = (s: string) => s.toLowerCase().replace(/[\s，。、；：！？\-_/()（）]/g, "");
  const sa = norm(a);
  const sb = norm(b);
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  const bigrams = (s: string) => {
    const set = new Set<string>();
    if (s.length === 1) {
      set.add(s);
      return set;
    }
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    return set;
  };
  const ba = bigrams(sa);
  const bb = bigrams(sb);
  let inter = 0;
  for (const g of ba) if (bb.has(g)) inter++;
  return inter / (ba.size + bb.size - inter || 1);
}

export function useCaseDetail(id: string | undefined) {
  const [c, setC] = useState<CaseDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [updateBody, setUpdateBody] = useState("");

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<"before" | "during" | "after" | "other">("before");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [uploadAnnotation, setUploadAnnotation] = useState<PhotoAnnotationData | undefined>(undefined);
  const [annotatingUpload, setAnnotatingUpload] = useState(false);
  const [uploadCaption, setUploadCaption] = useState("");
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<EvidenceItem | null>(null);

  const [showInternalClose, setShowInternalClose] = useState(false);

  const [editingLocation, setEditingLocation] = useState(false);
  const [allLocations, setAllLocations] = useState<LocationItem[]>([]);
  const [contractors, setContractors] = useState<ContractorItem[]>([]);
  const [contractorUsers, setContractorUsers] = useState<AccountUser[]>([]);
  useEffect(() => {
    listContractors().then((r) => setContractors(r.data ?? [])).catch(() => {});
  }, []);
  useEffect(() => {
    const r = getRole();
    if (r === "pm" || r === "admin") {
      listContractorUsers().then((list) => setContractorUsers(list ?? [])).catch(() => {});
    }
  }, []);
  const [locQuery, setLocQuery] = useState("");
  const [editLocationId, setEditLocationId] = useState("");
  const [editLocationDetail, setEditLocationDetail] = useState("");

  const [editingProblem, setEditingProblem] = useState(false);
  const [editDesc, setEditDesc] = useState("");
  const [editMethod, setEditMethod] = useState("");
  const [editRemark, setEditRemark] = useState("");
  const [editTrade, setEditTrade] = useState("");
  const [editSymptom, setEditSymptom] = useState("");
  const [editCause, setEditCause] = useState("");
  const [editReporterParty, setEditReporterParty] = useState("我方");
  const [editPriority, setEditPriority] = useState("general");

  const [editingProcessing, setEditingProcessing] = useState(false);
  const [editEngineerId, setEditEngineerId] = useState("");
  const [editContractorPartyId, setEditContractorPartyId] = useState("");
  const [editContractorContactId, setEditContractorContactId] = useState("");
  const [editContractorUserId, setEditContractorUserId] = useState("");
  const [editDueDate, setEditDueDate] = useState("");

  const [closeCause, setCloseCause] = useState(CAUSES[0]);
  const [closeReason, setCloseReason] = useState("");

  const [handoverMode, setHandoverMode] = useState<"pass" | "fail" | null>(null);
  const [handoverSigner, setHandoverSigner] = useState("");
  const [handoverSigners, setHandoverSigners] = useState<{ signer_contact_id: string; name: string | null; title: string | null }[]>([]);
  const [handoverDate, setHandoverDate] = useState(() => taipeiToday());
  const [handoverOnBehalf, setHandoverOnBehalf] = useState("");
  const [handoverFailReason, setHandoverFailReason] = useState(REWORK_REASONS[0]);
  const [handoverNote, setHandoverNote] = useState("");

  const [endBlockerTarget, setEndBlockerTarget] = useState<CaseBlockerItem | null>(null);

  const [rejectMode, setRejectMode] = useState<"void" | "return" | null>(null);
  const [showTriageChoice, setShowTriageChoice] = useState(false);

  const [handoversList, setHandoversList] = useState<HandoverSummary[]>([]);
  const [rejectReason, setRejectReason] = useState("");

  const [showMerge, setShowMerge] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeQuery, setMergeQuery] = useState("");
  const [candidateCases, setCandidateCases] = useState<Case[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  const [showAssign, setShowAssign] = useState(false);
  const [assignEng, setAssignEng] = useState("eng_1");
  const [assignContractor, setAssignContractor] = useState("");
  const [assignContractorUser, setAssignContractorUser] = useState("");
  const [assignDue, setAssignDue] = useState("");
  const [assignPriority, setAssignPriority] = useState("general");
  const [assignTrade, setAssignTrade] = useState("");
  const [assignSymptom, setAssignSymptom] = useState("");
  const [assignNote, setAssignNote] = useState("");

  const [showReturn, setShowReturn] = useState(false);
  const [reworkReason, setReworkReason] = useState(REWORK_REASONS[0]);
  const [returnAttributedParty, setReturnAttributedParty] = useState("承攬商");
  const [returnNote, setReturnNote] = useState("");

  const [showBlocker, setShowBlocker] = useState(false);
  const [blockerReason, setBlockerReason] = useState(BLOCKER_REASONS[0]);
  const [blockerDate, setBlockerDate] = useState("");
  const [blockerNote, setBlockerNote] = useState("");

  const [photoActionTarget, setPhotoActionTarget] = useState<EvidenceItem | null>(null);
  const [photoActionMode, setPhotoActionMode] = useState<"unlink" | "void">("unlink");
  const [photoActionReason, setPhotoActionReason] = useState("");

  const load = () => {
    if (!id) return;
    getCase(id)
      .then((data) => {
        setC(data);
        setAssignEng(data.responsible_engineer_id ?? "eng_1");
        setAssignContractor(data.contractor_party_id ?? "");
        setAssignContractorUser(data.contractor_user_id ?? "");
        setAssignDue(data.due_date ? String(data.due_date).slice(0, 10) : "");
        setAssignPriority(data.priority ?? "general");
        setAssignTrade(data.trade_id ?? "");
        setAssignSymptom(data.symptom_id ?? "");
        setCloseCause(data.cause_id ?? CAUSES[0]);
      })
      .catch((e) => setError(String((e as Error)?.message ?? e)));
  };

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    if (!handoverMode) return;
    listHandoverSigners()
      .then((r) => setHandoverSigners(r.data))
      .catch((e) => setError(String(e?.message ?? e)));
  }, [handoverMode]);

  useEffect(() => {
    if (!msg) return;
    const timer = window.setTimeout(() => setMsg(null), 30000);
    return () => window.clearTimeout(timer);
  }, [msg]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 30000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!showMerge) return;
    setLoadingCandidates(true);
    listCases({})
      .then((res) => setCandidateCases(res.data ?? []))
      .catch(() => {})
      .finally(() => setLoadingCandidates(false));
  }, [showMerge]);

  const mergeSuggestions = useMemo(() => {
    if (!c) return [];
    const curLocObj = c.locations?.find((l) => l.is_primary) ?? c.locations?.[0] ?? null;
    const curLocName = (c.primary_location_name || curLocObj?.location_name || "").trim().toLowerCase();
    const curLocCode = (curLocObj?.drawing_code || "").trim().toLowerCase();
    const q = mergeQuery.trim().toLowerCase();

    return candidateCases
      .filter((item) => item.id !== c.id && item.status !== "merged")
      .map((item) => {
        const itemLoc = (item.primary_location_name || item.location_detail || "").trim().toLowerCase();
        const sameLocation = Boolean(
          (curLocCode && itemLoc.includes(curLocCode)) ||
            (curLocName && itemLoc && (itemLoc.includes(curLocName) || curLocName.includes(itemLoc)))
        );
        const descSim = textSimilarity(c.description || "", item.description || "");
        const score = (sameLocation ? 50 : 0) + Math.round(descSim * 50);
        return { item, sameLocation, descPct: Math.round(descSim * 100), score };
      })
      .filter(({ item }) => {
        if (!q) return true;
        return `${item.case_no} ${item.primary_location_name ?? ""} ${item.description ?? ""}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  }, [c, candidateCases, mergeQuery]);

  const anyModalOpen = Boolean(
    lightboxPhoto ||
      photoActionTarget ||
      showUploadModal ||
      editingLocation ||
      editingProblem ||
      showMerge ||
      handoverMode ||
      showInternalClose ||
      rejectMode ||
      showBlocker ||
      showReturn ||
      showAssign ||
      editingProcessing ||
      showTriageChoice,
  );

  useEscapeKey(anyModalOpen && !annotatingUpload, () => {
    if (lightboxPhoto) setLightboxPhoto(null);
    else if (photoActionTarget) setPhotoActionTarget(null);
    else if (showUploadModal) setShowUploadModal(false);
    else if (editingLocation) setEditingLocation(false);
    else if (editingProblem) setEditingProblem(false);
    else if (editingProcessing) setEditingProcessing(false);
    else if (showMerge) setShowMerge(false);
    else if (handoverMode) setHandoverMode(null);
    else if (showInternalClose) setShowInternalClose(false);
    else if (rejectMode) setRejectMode(null);
    else if (showBlocker) setShowBlocker(false);
    else if (showReturn) setShowReturn(false);
    else if (showAssign) setShowAssign(false);
    else if (showTriageChoice) setShowTriageChoice(false);
  });

  const handleToggleVisibility = async () => {
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      const next = c.visibility === "shared" ? "internal" : "shared";
      await patchCase(c.id, { visibility: next });
      setMsg(`可見範圍已切換為「${next === "shared" ? "共享" : "內部（僅我方）"}」`);
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const handleAddUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c || !updateBody.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addUpdate(c.id, { body: updateBody.trim(), visibility: "internal" });
      setUpdateBody("");
      setMsg("已新增進度紀錄");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async () => {
    if (!c || !uploadFile) return;
    setBusy(true);
    setError(null);
    try {
      await uploadEvidence({
        caseId: c.id,
        file: uploadFile,
        phase: uploadPhase,
        caption: uploadCaption || undefined,
      });
      setUploadFile(null);
      setUploadPreviewUrl(null);
      setUploadAnnotation(undefined);
      setUploadCaption("");
      setShowUploadModal(false);
      setMsg(`已上傳${PHASE_LABEL[uploadPhase]}照片`);
      load();
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c) return;
    const isInitialSignoff = c.status === "new" || c.status === "pending_triage";
    if (isInitialSignoff && (!assignEng || !assignContractor.trim() || !assignDue)) {
      setError("派工進入追蹤必填：負責工程師、承攬商、預計改善日");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await assignCase(c.id, {
        responsible_engineer_id: assignEng,
        contractor_party_id: assignContractor.trim() || c.contractor_party_id || "承攬商",
        contractor_user_id: assignContractorUser || null,
        due_date: assignDue || undefined,
        priority: assignPriority,
        trade_id: assignTrade || undefined,
        symptom_id: assignSymptom || undefined,
        signoff_note: assignNote.trim() || undefined,
      });
      setShowAssign(false);
      setAssignNote("");
      setMsg(isInitialSignoff ? "已完成主管確認簽核，案件已進入追蹤（處理中）" : "已更新派工設定");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleInternalClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c) return;
    if (!closeCause) {
      setError("內部結案必填：原因分類");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await internalCloseCase(c.id, {
        cause_id: closeCause,
        reason: closeReason.trim() || undefined,
      });
      setShowInternalClose(false);
      setCloseReason("");
      setMsg("已完成內部結案");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      await returnCase(c.id, {
        rework_reason: reworkReason,
        attributed_party_id: returnAttributedParty,
        reason: returnNote || reworkReason,
      });
      setShowReturn(false);
      setReturnNote("");
      setMsg("已退回（Rework）給工程師重新處理");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c || !handoverMode) return;
    if (!handoverSigner || !handoverDate) {
      setError("點交登記必須選擇簽署人並填寫點交日期");
      return;
    }
    if (!c.active_handover_id) {
      setError("此案件尚未加入任何預定點交批次，請先點擊「加入點交批次」後再登記結果");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await handoverCase(c.id, {
        result: handoverMode,
        handover_id: c.active_handover_id,
        signer_contact_id: handoverSigner,
        handover_date: handoverDate,
        on_behalf_of: handoverOnBehalf.trim() || undefined,
        rework_reason: handoverMode === "fail" ? handoverFailReason : undefined,
        note: handoverNote.trim() || undefined,
      });
      setHandoverMode(null);
      setHandoverSigner("");
      setHandoverNote("");
      setMsg(
        handoverMode === "pass"
          ? "點交通過，已外部結案（鎖定唯讀）"
          : "已登記點交未過，案件退回處理中（外部 Rework）"
      );
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c) return;
    if (!blockerDate) {
      setError("請填寫預計可開始日");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addBlocker(c.id, {
        reason_category: blockerReason,
        expected_resume_date: blockerDate,
        note: blockerNote || undefined,
      });
      setShowBlocker(false);
      setBlockerNote("");
      setMsg("已登記卡關");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleEndBlocker = async (blockerId: string) => {
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      await endBlocker(c.id, blockerId);
      setMsg("已結束卡關");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c) return;
    if (!rejectMode || !rejectReason.trim()) {
      setError("請填寫退回或作廢原因");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await rejectCase(c.id, {
        action: rejectMode,
        reason: rejectReason.trim(),
      });
      setRejectMode(null);
      setRejectReason("");
      setMsg(rejectMode === "void" ? "已作廢此案件（鎖定唯讀）" : "已退回通報人補件");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const handleMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c || !mergeTargetId.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await mergeCase(c.id, { duplicate_of_case_id: mergeTargetId.trim() });
      setShowMerge(false);
      setMergeTargetId("");
      setMsg("已合併重複案件");
      load();
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
    }
  };

  const role = getRole();
  const isPM = role === "pm" || role === "admin";
  const activeEvidences = (c?.evidences ?? []).filter((e: EvidenceItem) => !e.voided);
  const activeBlockers = (c?.blockers ?? []).filter((b) => !b.ended_at);
  const returnDecision = c?.decisions?.find((d) => d.decision === "return") ?? null;

  const todayStr = taipeiToday();
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  const dueStr = c?.due_date ? String(c.due_date).slice(0, 10) : null;
  const dueDiffDays = dueStr
    ? Math.floor((new Date(`${dueStr}T00:00:00Z`).getTime() - todayMs) / 86400000)
    : null;
  const reportedStr = c?.reported_at ? String(c.reported_at).slice(0, 10) : null;
  const daysSinceReported = reportedStr
    ? Math.max(0, Math.floor((todayMs - new Date(`${reportedStr}T00:00:00Z`).getTime()) / 86400000))
    : null;

  const isInternalSelfClose = Boolean(c && isInternalSelfCloseCase(c));
  const isHardTerminal = Boolean(c && isClosedCaseStatus(c.status));
  const waitingVerifyDays = c ? getWaitingVerificationDays(c, todayStr) : null;
  const isTerminal = isHardTerminal || isInternalSelfClose;
  const actor = getActor();
  const isEngineerRole = role === "engineer";
  const isContractorRole = role === "contractor";
  const canEngineerEdit =
    !isEngineerRole ||
    c?.responsible_engineer_id === actor ||
    c?.entered_by === actor;
  const canContractorFieldWork =
    isContractorRole && Boolean(c?.contractor_user_id && c.contractor_user_id === actor);
  const canUploadPhoto = Boolean(
    c && (canContractorFieldWork || canEngineerEdit) && (c.status === "processing" || c.status === "returned_triage"),
  );
  const canEditInfo = Boolean(
    c &&
      !isContractorRole &&
      canEngineerEdit &&
      ["new", "pending_triage", "returned_triage", "processing", "submitted"].includes(c.status),
  );
  const canEditFieldWork = Boolean(c && (canContractorFieldWork || (!isContractorRole && canEngineerEdit)) && c.status === "processing");
  const beforeCount = activeEvidences.filter((e: EvidenceItem) => e.phase === "before").length;
  const afterCount = activeEvidences.filter((e: EvidenceItem) => e.phase === "after").length;
  const hasBeforeGate = Boolean(beforeCount > 0 || c?.no_before_photo_reason);
  const hasAfterGate = afterCount > 0;
  const readyToSubmit = hasBeforeGate && hasAfterGate;

  return {
    c,
    error,
    setError,
    msg,
    setMsg,
    busy,
    setBusy,
    load,
    isPM,
    activeEvidences,
    activeBlockers,
    returnDecision,
    dueDiffDays,
    waitingVerifyDays,
    daysSinceReported,
    isInternalSelfClose,
    isHardTerminal,
    isTerminal,
    canUploadPhoto,
    canEditInfo,
    canEditFieldWork,
    hasBeforeGate,
    hasAfterGate,
    readyToSubmit,
    showUploadModal,
    setShowUploadModal,
    uploadPhase,
    setUploadPhase,
    uploadFile,
    setUploadFile,
    uploadPreviewUrl,
    setUploadPreviewUrl,
    uploadAnnotation,
    setUploadAnnotation,
    annotatingUpload,
    setAnnotatingUpload,
    uploadCaption,
    setUploadCaption,
    uploadInputRef,
    lightboxPhoto,
    setLightboxPhoto,
    showInternalClose,
    setShowInternalClose,
    editingLocation,
    setEditingLocation,
    allLocations,
    setAllLocations,
    contractors,
    locQuery,
    setLocQuery,
    editLocationId,
    setEditLocationId,
    editLocationDetail,
    setEditLocationDetail,
    editingProblem,
    setEditingProblem,
    editDesc,
    setEditDesc,
    editMethod,
    setEditMethod,
    editRemark,
    setEditRemark,
    editTrade,
    setEditTrade,
    editSymptom,
    setEditSymptom,
    editCause,
    setEditCause,
    editReporterParty,
    setEditReporterParty,
    editPriority,
    setEditPriority,
    editingProcessing,
    setEditingProcessing,
    editEngineerId,
    setEditEngineerId,
    editContractorPartyId,
    setEditContractorPartyId,
    editContractorContactId,
    setEditContractorContactId,
    editContractorUserId,
    setEditContractorUserId,
    editDueDate,
    setEditDueDate,
    closeCause,
    setCloseCause,
    closeReason,
    setCloseReason,
    handoverMode,
    setHandoverMode,
    handoverSigner,
    setHandoverSigner,
    handoverSigners,
    handoverDate,
    setHandoverDate,
    handoverOnBehalf,
    setHandoverOnBehalf,
    handoverFailReason,
    setHandoverFailReason,
    handoverNote,
    setHandoverNote,
    endBlockerTarget,
    setEndBlockerTarget,
    rejectMode,
    setRejectMode,
    showTriageChoice,
    setShowTriageChoice,
    handoversList,
    setHandoversList,
    rejectReason,
    setRejectReason,
    showMerge,
    setShowMerge,
    mergeTargetId,
    setMergeTargetId,
    mergeQuery,
    setMergeQuery,
    loadingCandidates,
    mergeSuggestions,
    showAssign,
    setShowAssign,
    assignEng,
    setAssignEng,
    assignContractor,
    setAssignContractor,
    assignContractorUser,
    setAssignContractorUser,
    contractorUsers,
    assignDue,
    setAssignDue,
    assignPriority,
    setAssignPriority,
    assignTrade,
    setAssignTrade,
    assignSymptom,
    setAssignSymptom,
    assignNote,
    setAssignNote,
    showReturn,
    setShowReturn,
    reworkReason,
    setReworkReason,
    returnAttributedParty,
    setReturnAttributedParty,
    returnNote,
    setReturnNote,
    showBlocker,
    setShowBlocker,
    blockerReason,
    setBlockerReason,
    blockerDate,
    setBlockerDate,
    blockerNote,
    setBlockerNote,
    photoActionTarget,
    setPhotoActionTarget,
    photoActionMode,
    setPhotoActionMode,
    photoActionReason,
    setPhotoActionReason,
    updateBody,
    setUpdateBody,
    handleAddUpdate,
    handleToggleVisibility,
    handleUpload,
    handleAssign,
    handleInternalClose,
    handleReturn,
    handleHandoverSubmit,
    handleAddBlocker,
    handleEndBlocker,
    handleRejectSubmit,
    handleMerge,
  };
}
