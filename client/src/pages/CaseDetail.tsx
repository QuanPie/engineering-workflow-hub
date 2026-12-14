import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  addBlocker,
  addHandoverCases,
  removeHandoverCase,
  addUpdate,
  assignCase,
  attachCaseLocation,
  endBlocker,
  getCase,
  getRole,
  handoverCase,
  internalCloseCase,
  listCases,
  deleteHandover,
  listContractors,
  listHandovers,
  listHandoverSigners,
  listLocations,
  updateHandover,
  type ContractorItem,
  mergeCase,
  patchCase,
  rejectCase,
  returnCase,
  unlinkEvidence,
  updateEvidenceLink,
  uploadEvidence,
  voidEvidence,
} from "../api";
import type { Case, CaseDetail as CaseDetailType, EvidenceItem, LocationItem } from "../types";
import { EvidenceImage } from "../components/EvidenceImage";
import { PhotoAnnotator, type PhotoAnnotationData } from "../components/PhotoAnnotator";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PhotoUploadModal } from "../components/PhotoUploadModal";
import { StitchSelect } from "../components/StitchSelect";
import { useEscapeKey } from "../hooks/useEscapeKey";

// 2-gram 文字相似度（支援中英文描述比對）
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

const STATUS_LABEL: Record<string, string> = {
  pending_triage: "待確認",
  new: "新建立",
  returned_triage: "簽核退回（待補件）",
  processing: "處理中",
  submitted: "待內部驗證",
  internally_closed: "內部結案",
  externally_closed: "外部結案",
  merged: "已合併",
  voided: "已作廢",
};

const STATUS_STYLE: Record<string, string> = {
  pending_triage: "bg-surface-muted text-ink-muted border border-border",
  new: "bg-primary-light text-primary",
  returned_triage: "bg-danger-bg text-danger font-semibold",
  processing: "bg-warning-bg text-warning",
  submitted: "bg-primary-light text-primary font-semibold",
  internally_closed: "bg-success-bg text-success",
  externally_closed: "bg-success-bg text-success font-semibold",
  merged: "bg-surface-muted text-ink-muted",
  voided: "bg-neutral-200 text-neutral-600 font-semibold",
};

const PHASE_LABEL: Record<string, string> = {
  before: "改善前",
  during: "施作中",
  after: "改善後",
  other: "其他（不匯出）",
};

const TRADES = ["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"];
const SYMPTOMS = ["漏水", "功能異常", "破損", "收尾整理不良", "未施作／遺漏", "其他"];
const CAUSES = ["施工不良", "工序配合", "二次破壞", "變更", "材料或設備問題", "其他"];
const BLOCKER_REASONS = ["材料", "業主進場", "其他工種", "等待前置工序", "設計澄清", "天候", "其他"];
const REWORK_REASONS = ["現場未完成", "品質不符", "照片不清／不足", "工程師誤判", "二次破壞", "其他"];

export default function CaseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [c, setC] = useState<CaseDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 進度一句話回報
  const [updateBody, setUpdateBody] = useState("");

  // 上傳照片
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<"before" | "during" | "after" | "other">("before");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [uploadAnnotation, setUploadAnnotation] = useState<PhotoAnnotationData | undefined>(undefined);
  const [annotatingUpload, setAnnotatingUpload] = useState(false);
  const [uploadCaption, setUploadCaption] = useState("");
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<EvidenceItem | null>(null);

  // 內部結案彈窗（必填 cause_id）
  const [showInternalClose, setShowInternalClose] = useState(false);

  // 編輯「位置與區域」
  const [editingLocation, setEditingLocation] = useState(false);
  const [allLocations, setAllLocations] = useState<LocationItem[]>([]);
  const [contractors, setContractors] = useState<ContractorItem[]>([]);
  useEffect(() => {
    listContractors().then((r) => setContractors(r.data ?? [])).catch(() => {});
  }, []);
  const [locQuery, setLocQuery] = useState("");
  const [editLocationId, setEditLocationId] = useState("");
  const [editLocationDetail, setEditLocationDetail] = useState("");

  // 編輯「問題與處置說明」
  const [editingProblem, setEditingProblem] = useState(false);
  const [editDesc, setEditDesc] = useState("");
  const [editMethod, setEditMethod] = useState("");
  const [editRemark, setEditRemark] = useState("");
  const [editTrade, setEditTrade] = useState("");
  const [editSymptom, setEditSymptom] = useState("");
  const [editCause, setEditCause] = useState("");
  const [editReporterParty, setEditReporterParty] = useState("我方");
  const [editPriority, setEditPriority] = useState("general");

  // 編輯「處理資訊」
  const [editingProcessing, setEditingProcessing] = useState(false);
  const [editEngineerId, setEditEngineerId] = useState("");
  const [editContractorPartyId, setEditContractorPartyId] = useState("");
  const [editContractorContactId, setEditContractorContactId] = useState("");
  const [editDueDate, setEditDueDate] = useState("");

  const [closeCause, setCloseCause] = useState(CAUSES[0]);
  const [closeReason, setCloseReason] = useState("");

  // 外部點交登記彈窗（通過 / 未過退回，必填簽署人 on_behalf_of）
  const [handoverMode, setHandoverMode] = useState<"pass" | "fail" | null>(null);
  const [handoverSigner, setHandoverSigner] = useState("");
  const [handoverSigners, setHandoverSigners] = useState<{ signer_contact_id: string; name: string | null; title: string | null }[]>([]);
  const [handoverDate, setHandoverDate] = useState(new Date().toISOString().slice(0, 10));
  const [handoverOnBehalf, setHandoverOnBehalf] = useState("");
  const [handoverFailReason, setHandoverFailReason] = useState(REWORK_REASONS[0]);
  const [handoverNote, setHandoverNote] = useState("");

  // 案件進程卡關詳情展開 & 結束卡關防呆確認 & 稽核軌跡篩選
  const [blockerDetailOpen, setBlockerDetailOpen] = useState(false);
  const [endBlockerTarget, setEndBlockerTarget] = useState<any | null>(null);
  const [auditFilter, setAuditFilter] = useState<"all" | "key">("all");
  const [caseNoCopied, setCaseNoCopied] = useState(false);

  // 關卡 1 拒絕簽核（退回補件 / 作廢）彈窗
  const [rejectMode, setRejectMode] = useState<"void" | "return" | null>(null);
  const [showTriageChoice, setShowTriageChoice] = useState(false);

  // 編輯點交批次彈窗
  const [showHandoverManager, setShowHandoverManager] = useState(false);
  const [handoversList, setHandoversList] = useState<any[]>([]);
  const [editingHandoverId, setEditingHandoverId] = useState<string | null>(null);
  const [editHandoverName, setEditHandoverName] = useState("");
  const [editHandoverDate, setEditHandoverDate] = useState("");
  const [deletingHandoverId, setDeletingHandoverId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // 合併重複案件彈窗（含位置＋描述相似建議）
  const [showMerge, setShowMerge] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeQuery, setMergeQuery] = useState("");
  const [candidateCases, setCandidateCases] = useState<Case[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  // 派工 / 主管簽核對話框（必填：負責工程師、承攬商、預計改善日）
  const [showAssign, setShowAssign] = useState(false);
  const [assignEng, setAssignEng] = useState("eng_1");
  const [assignContractor, setAssignContractor] = useState("");
  const [assignDue, setAssignDue] = useState("");
  const [assignPriority, setAssignPriority] = useState("general");
  const [assignTrade, setAssignTrade] = useState("");
  const [assignSymptom, setAssignSymptom] = useState("");
  const [assignNote, setAssignNote] = useState("");

  // 退回 Rework 對話框（含責任歸屬）
  const [showReturn, setShowReturn] = useState(false);
  const [reworkReason, setReworkReason] = useState(REWORK_REASONS[0]);
  const [returnAttributedParty, setReturnAttributedParty] = useState("承攬商");
  const [returnNote, setReturnNote] = useState("");

  // 登記卡關抽屜
  const [showBlocker, setShowBlocker] = useState(false);
  const [blockerReason, setBlockerReason] = useState(BLOCKER_REASONS[0]);
  const [blockerDate, setBlockerDate] = useState("");
  const [blockerNote, setBlockerNote] = useState("");

  // 照片移除 / 作廢防呆對話框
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

  // 操作完成／錯誤提示浮動 Dialog：30 秒後自動消失，亦可手動關閉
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

  // 開啟合併重複案件彈窗時，自動載入候選清單以計算位置＋描述相似度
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
    const curLocObj = c.locations?.find((l: any) => l.is_primary) ?? c.locations?.[0] ?? null;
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
      showAssign,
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
  });

  if (error && !c) {
    return (
      <div className="p-6 bg-danger-bg border border-danger/30 text-danger rounded-xl">
        載入失敗：{error}
      </div>
    );
  }
  if (!c) {
    return <div className="p-6 text-ink-muted">載入中...</div>;
  }

  const role = getRole();
  const isPM = role === "pm" || role === "admin";
  const activeEvidences = (c.evidences ?? []).filter((e: EvidenceItem) => !e.voided);
  const activeBlockers = (c.blockers ?? []).filter((b: any) => !b.ended_at);
  const returnDecision = c.decisions?.find((d: any) => d.decision === "return") ?? null;

  const handleToggleVisibility = async () => {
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
    if (!updateBody.trim()) return;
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
    if (!uploadFile) return;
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

  const openHandoverManager = () => {
    setEditingHandoverId(null);
    setDeletingHandoverId(null);
    setShowHandoverManager(true);
    listHandovers()
      .then((r) => setHandoversList(r.data ?? []))
      .catch(() => {});
  };

  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverMode) return;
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
    if (!mergeTargetId.trim()) return;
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

  // M3 3-column metrics computation
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
  const dueStr = c.due_date ? String(c.due_date).slice(0, 10) : null;
  const dueDiffDays = dueStr
    ? Math.floor((new Date(`${dueStr}T00:00:00Z`).getTime() - todayMs) / 86400000)
    : null;
  const reportedStr = c.reported_at ? String(c.reported_at).slice(0, 10) : null;
  const daysSinceReported = reportedStr
    ? Math.max(0, Math.floor((todayMs - new Date(`${reportedStr}T00:00:00Z`).getTime()) / 86400000))
    : null;
  const isInternalSelfClose =
    c.status === "internally_closed" &&
    c.reporter_party_id === "我方" &&
    !c.active_handover_id &&
    !(c.handover_ids && c.handover_ids.length > 0);
  const isHardTerminal =
    c.status === "externally_closed" || c.status === "merged" || c.status === "voided";
  const isTerminal = isHardTerminal || isInternalSelfClose;
  // 關卡 1（new/pending_triage）鎖定過多現場操作，僅於處理中或簽核退回補件時開放上傳照片
  const canUploadPhoto = c.status === "processing" || c.status === "returned_triage";
  const canEditInfo = ["new", "pending_triage", "returned_triage", "processing", "submitted"].includes(c.status);
  const canEditFieldWork = c.status === "processing";
  const beforeCount = activeEvidences.filter((e: EvidenceItem) => e.phase === "before").length;
  const afterCount = activeEvidences.filter((e: EvidenceItem) => e.phase === "after").length;
  const hasBeforeGate = beforeCount > 0 || Boolean(c.no_before_photo_reason);
  const hasAfterGate = afterCount > 0;
  const readyToSubmit = hasBeforeGate && hasAfterGate;

  return (
    <div className="space-y-5 pb-36 md:pb-20">
      {/* Sticky Top Bar（精簡：僅留案號、狀態、可見範圍與匯出） */}
      <div className="sticky top-0 z-20 bg-surface/95 backdrop-blur-sm border border-border rounded-xl px-4 sm:px-5 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={isPM ? "/cases" : "/tasks"}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            <span>{isPM ? "返回清單" : "返回我的任務"}</span>
          </Link>
          <span className="text-border">|</span>
          <h1 className="text-[22px] leading-[30px] font-bold font-mono-num text-ink">{c.case_no}</h1>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(c.case_no);
                setCaseNoCopied(true);
                window.setTimeout(() => setCaseNoCopied(false), 1500);
              } catch {
                setError("複製失敗，請手動複製案號");
              }
            }}
            title={caseNoCopied ? "已複製" : "複製案號"}
            aria-label="複製案號"
            className={`inline-flex items-center justify-center h-7 w-7 -ml-1.5 rounded-md transition-colors ${
              caseNoCopied
                ? "text-success bg-success-bg"
                : "text-ink-muted hover:text-primary hover:bg-surface-muted"
            }`}
          >
            <span className="material-symbols-outlined !text-[16px]">
              {caseNoCopied ? "check" : "content_copy"}
            </span>
          </button>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              STATUS_STYLE[c.status] ?? "bg-surface-muted text-ink-muted"
            }`}
          >
            {STATUS_LABEL[c.status] ?? c.status}
          </span>
          {c.is_emergency ? (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-bg text-danger">
              緊急
            </span>
          ) : null}
          {activeBlockers.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-bg text-warning">
              卡關中 ({activeBlockers.length})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPM && (
            <button
              type="button"
              onClick={handleToggleVisibility}
              disabled={busy}
              className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[16px]">
                {c.visibility === "shared" ? "public" : "lock"}
              </span>
              <span>{c.visibility === "shared" ? "共享（對外可見）" : "內部（僅我方）"}</span>
            </button>
          )}

          {isPM && !isHardTerminal && (
            <button
              type="button"
              onClick={openHandoverManager}
              className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[16px]">inventory_2</span>
              <span>編輯點交批次</span>
            </button>
          )}
        </div>
      </div>

      {/* 頂部整合模組：關卡流程 Pipeline + 關卡驅動行動卡 */}
      <section className="bg-surface border border-border rounded-xl p-4 shadow-sm space-y-3">
        {(() => {
          const hasActiveBlocker = activeBlockers.length > 0;
          const primaryBlocker = activeBlockers[0];
          const isStopped = c.status === "voided" || c.status === "merged";
          const isReturnedTriage = c.status === "returned_triage";
          const hasReworkReturn =
            c.status === "processing" &&
            (Boolean(returnDecision) ||
              (c.audit_logs ?? []).some(
                (l: any) => l.action === "return" || l.action === "handover_fail",
              ));
          const stageIndex =
            c.status === "new" || c.status === "pending_triage" || isReturnedTriage || isStopped
              ? 1
              : c.status === "processing"
                ? 2
                : c.status === "submitted"
                  ? 3
                  : c.status === "internally_closed"
                    ? isInternalSelfClose
                      ? 6
                      : 5
                    : c.status === "externally_closed"
                      ? 6
                      : 1;

          const steps = [
            { key: "created", label: "通報建案" },
            {
              key: "review",
              label: isReturnedTriage
                ? "審核退回"
                : c.status === "voided"
                  ? "已作廢"
                  : c.status === "merged"
                    ? "已合併"
                    : "審核進入",
            },
            {
              key: "processing",
              label: hasActiveBlocker
                ? `處理中／${primaryBlocker?.reason_category || "卡關"}`
                : "處理中",
            },
            { key: "submitted", label: "待驗證" },
            { key: "internally_closed", label: "內部結案" },
            { key: "externally_closed", label: isInternalSelfClose ? "免點交" : "外部點交" },
          ];

          const currentStageSummary =
            c.status === "voided"
              ? "已作廢（終態）"
              : c.status === "merged"
                ? "已合併（終態）"
                : isReturnedTriage
                  ? "[1] 審核退回補件"
                  : c.status === "new" || c.status === "pending_triage"
                    ? "[1] 審核進入（待主管簽核）"
                    : c.status === "processing"
                      ? hasActiveBlocker
                        ? `[2] 處理中／${primaryBlocker?.reason_category || "卡關中"}`
                        : "[2] 處理中（現場追蹤）"
                      : c.status === "submitted"
                        ? "[3] 待內部驗證"
                        : isInternalSelfClose
                          ? "[4] 內部結案（終態）"
                          : c.status === "internally_closed"
                            ? "[4] 內部結案 → 待外部點交"
                            : "[5] 外部點交結案";

          return (
            <div className="py-2.5">
              {/* 6 階段進程條（無欄框、頭尾對齊下方關卡卡） */}
              <div className="grid grid-cols-6 gap-1 items-start">
                {steps.map((st, idx) => {
                  const done =
                    !isStopped &&
                    (idx < stageIndex ||
                      c.status === "externally_closed" ||
                      (isInternalSelfClose && idx <= 5));
                  const current =
                    !isStopped &&
                    idx === stageIndex &&
                    c.status !== "externally_closed" &&
                    !isInternalSelfClose;
                  const isBlockedStep = st.key === "processing" && hasActiveBlocker;
                  const isStoppedStep = st.key === "review" && isStopped;
                  const isReturnedNode =
                    (st.key === "review" && isReturnedTriage) ||
                    (st.key === "submitted" && hasReworkReturn);

                  const circleClass = isStoppedStep
                    ? "bg-danger text-white ring-2 ring-danger/30"
                    : isReturnedNode
                      ? "bg-slate-400 text-white"
                      : isBlockedStep
                        ? "bg-orange-500 text-white ring-2 ring-orange-300"
                        : done
                          ? "bg-[#7FA08E] text-white"
                          : current
                            ? "bg-primary text-white ring-2 ring-primary/30"
                            : "bg-surface text-ink-muted border border-border";

                  const labelClass = isStoppedStep
                    ? "font-bold text-danger"
                    : isReturnedNode
                      ? "font-semibold text-slate-500"
                      : isBlockedStep
                        ? "font-bold text-orange-600 underline decoration-dotted"
                        : current
                          ? "font-bold text-primary"
                          : done
                            ? "font-medium text-[#5E7C6B]"
                            : "text-ink-muted";

                  return (
                    <div
                      key={st.key}
                      onClick={() => {
                        if (isBlockedStep) setBlockerDetailOpen((v) => !v);
                      }}
                      title={isBlockedStep ? "點擊檢視卡關詳細說明" : undefined}
                      className={`relative flex flex-col items-center gap-1.5 min-w-0 ${
                        isBlockedStep ? "cursor-pointer" : ""
                      }`}
                    >
                      {idx < steps.length - 1 && (
                        <div
                          className={`absolute top-3 left-1/2 w-full h-0.5 ${
                            done ? "bg-[#B2C9BC]" : "bg-border"
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${circleClass}`}
                      >
                        {isStoppedStep ? "!" : isBlockedStep ? "⚠" : done ? "✓" : idx}
                      </span>
                      <span className={`text-xs sm:text-[13px] leading-tight text-center break-words w-full px-0.5 ${labelClass}`}>
                        {st.label}
                        {isReturnedNode && (
                          <span className="block text-[11px] text-slate-500 font-medium mt-0.5">
                            （退回）
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {/* 關卡驅動行動卡（依規格書 v0.4 狀態機嚴格卡控） */}
      {(c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage") && (
        <div
          className={`rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 border ${
            c.status === "returned_triage"
              ? "bg-danger-bg/40 border-danger/40"
              : "bg-primary-light/70 border-primary/40"
          }`}
        >
          <div className="space-y-0.5">
            <div
              className={`text-sm font-bold flex items-center gap-1.5 ${
                c.status === "returned_triage" ? "text-danger" : "text-primary"
              }`}
            >
              <span className="material-symbols-outlined text-[18px] shrink-0">
                {c.status === "returned_triage" ? "undo" : "verified"}
              </span>
              <span>
                {c.status === "returned_triage"
                  ? "關卡 1：審核退回補件"
                  : "關卡 1：審核進入"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {c.status === "returned_triage"
                ? "請依退回原因補齊照片或資訊後，由工程主管重新確認簽核派工或作廢。"
                : "待工程主管確認簽核（本階段僅限簽核派工、退回、作廢或合併）。簽核派工必填：負責工程師、承攬商、預計改善日；退回與作廢皆須填寫原因。"}
            </p>
          </div>
          {isPM ? (
            <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => {
                  setRejectMode("void");
                  setRejectReason("");
                }}
                className="h-10 px-3 rounded-lg border border-danger/50 bg-surface hover:bg-danger-bg/40 text-danger text-xs font-semibold"
              >
                作廢
              </button>
              <button
                type="button"
                onClick={() => {
                  setRejectMode("return");
                  setRejectReason("");
                }}
                className="h-10 px-3 rounded-lg border border-warning/60 bg-surface hover:bg-warning-bg/50 text-warning text-xs font-semibold"
              >
                退回補件
              </button>
              <button
                type="button"
                onClick={() => setShowMerge(true)}
                className="h-10 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-semibold"
              >
                判定重複
              </button>
              <button
                type="button"
                onClick={() => setShowAssign(true)}
                className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm"
              >
                <span className="material-symbols-outlined text-[18px]">how_to_reg</span>
                <span>確認簽核並派工</span>
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-primary bg-surface px-3 py-1.5 rounded-lg border border-primary/20">
              {c.status === "returned_triage" ? "已退回待補件" : "等待工程主管簽核"}
            </span>
          )}
        </div>
      )}

      {c.status === "processing" && (
        <div className="bg-surface border border-warning/40 rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="text-sm font-bold text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-warning text-[18px] shrink-0">engineering</span>
              <span>關卡 2：處理中</span>
            </div>
            <p className="text-xs text-ink-muted">現場改善追蹤中，提交驗證前須完成以下必填檢查：</p>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className={hasBeforeGate ? "text-success font-semibold" : "text-danger font-semibold"}>
                {hasBeforeGate ? "✓ 改善前照片（或略過理由）" : "✕ 缺改善前照片（或略過理由）"}
              </span>
              <span className={hasAfterGate ? "text-success font-semibold" : "text-danger font-semibold"}>
                {hasAfterGate ? "✓ 改善後照片" : "✕ 缺改善後照片（無法略過）"}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <button
              type="button"
              onClick={() => {
                if (activeBlockers.length > 0) {
                  setEndBlockerTarget(activeBlockers[0]);
                } else {
                  setShowBlocker(true);
                }
              }}
              className={`hidden md:inline-flex h-9 px-3 rounded-lg border text-xs font-semibold items-center gap-1 shadow-sm cursor-pointer transition active:scale-[0.98] ${
                activeBlockers.length > 0
                  ? "border-amber-600 bg-white text-amber-600 hover:bg-amber-50"
                  : "border-warning/60 bg-white text-warning hover:bg-warning-bg/50"
              }`}
            >
              <span className="material-symbols-outlined !text-[15px]">
                {activeBlockers.length > 0 ? "lock_open" : "block"}
              </span>
              <span>{activeBlockers.length > 0 ? "結束卡關" : "登記卡關"}</span>
            </button>
            {isPM && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditEngineerId(c.responsible_engineer_id ?? "");
                    setEditContractorPartyId(c.contractor_party_id ?? "");
                    setEditContractorContactId((c.contractor_contact_id ?? "").replace(/[（）()]/g, "").trim());
                    setEditDueDate(c.due_date ? String(c.due_date).slice(0, 10) : "");
                    setEditingProcessing(true);
                  }}
                  className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink"
                >
                  變更派工
                </button>
                <button
                  type="button"
                  onClick={() => setShowMerge(true)}
                  className="h-9 px-3 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink"
                >
                  判定重複
                </button>
              </>
            )}
            <button
              type="button"
              disabled={activeBlockers.length > 0}
              title={activeBlockers.length > 0 ? "卡關中無法提交驗證，請先結束卡關" : undefined}
              onClick={() => navigate(`/cases/${c.id}/submit`)}
              className={`hidden md:inline-flex h-9 px-4 rounded-lg text-xs font-semibold items-center gap-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                readyToSubmit
                  ? "bg-success hover:opacity-90 text-white"
                  : "bg-primary hover:bg-primary-hover text-white"
              }`}
            >
              <span className="material-symbols-outlined !text-[15px]">task_alt</span>
              <span>{readyToSubmit ? "提交內部驗證" : "前往補件並提交"}</span>
            </button>
          </div>
        </div>
      )}

      {c.status === "submitted" && (
        <div className="bg-primary-light/60 border border-primary/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-primary text-[18px] shrink-0">fact_check</span>
              <span>關卡 3：待驗證</span>
            </div>
            <p className="text-xs text-ink-muted">
              照片與進度已鎖定；內部結案必填「原因分類」，若未達標準請退回重工（Rework）並記錄責任歸屬。
            </p>
          </div>
          {isPM ? (
            <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => setShowReturn(true)}
                disabled={busy}
                className="h-10 px-4 rounded-lg bg-danger hover:opacity-90 text-white text-xs font-semibold"
              >
                退回重工（Rework）
              </button>
              <button
                type="button"
                onClick={() => setShowInternalClose(true)}
                disabled={busy}
                className="h-10 px-4 rounded-lg bg-success hover:opacity-90 text-white text-sm font-semibold"
              >
                內部結案
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-primary bg-surface px-3 py-1.5 rounded-lg border border-primary/20">
              已送交工程主管審核中
            </span>
          )}
        </div>
      )}

      {c.status === "internally_closed" && !isInternalSelfClose && (
        <div className="bg-emerald-50 border border-success/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-bold text-success flex items-center gap-1.5 flex-wrap">
              <span className="material-symbols-outlined text-success text-[18px] shrink-0">event_available</span>
              <span>關卡 4：內部結案</span>
              {c.active_handover_name ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-success/30 text-xs font-medium text-ink">
                  <span className="material-symbols-outlined !text-[14px] text-success">inventory_2</span>
                  <span>所屬點交批次：{c.active_handover_name}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-bg text-warning text-xs font-medium">
                  <span className="material-symbols-outlined !text-[14px]">info</span>
                  <span>尚未排入預定點交批次</span>
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted">
              {c.active_handover_id
                ? `待外部點交登記${c.active_handover_draft_result ? `；已有「${c.active_handover_draft_result === "pass" ? "通過" : "未過"}」草稿` : ""}${c.reporter_party_id ? `（提出方：${c.reporter_party_id}）` : ""}。`
                : "此案尚未排入預定點交批次，請前往案件清單的點交模式建立或加入批次。"}
            </p>
          </div>
          {isPM && (
            <div className="hidden md:flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              {c.active_handover_id ? (
                <>
                  <button
                    type="button"
                    onClick={() => setHandoverMode("fail")}
                    disabled={busy}
                    className="h-10 px-3.5 rounded-lg border border-danger text-danger bg-surface hover:bg-danger-bg/40 text-xs font-semibold"
                  >
                    點交未過（退回重工）
                  </button>
                  <button
                    type="button"
                    onClick={() => setHandoverMode("pass")}
                    disabled={busy}
                    className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold"
                  >
                    點交通過（外部結案）
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate("/cases?tab=handover")}
                  disabled={busy}
                  className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined !text-[16px]">inventory_2</span>
                  <span>前往點交模式</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {isTerminal && (
        <div className="bg-surface-muted border border-border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-ink flex items-center gap-1.5">
              <span className="material-symbols-outlined text-success text-[18px]">lock</span>
              <span>
                {c.status === "voided"
                  ? "此案件已作廢（唯讀鎖定）"
                  : c.status === "merged"
                    ? "此案件已判定重複並合併（唯讀鎖定）"
                    : isInternalSelfClose
                      ? "內部結案完成（提出方為我方，已進入唯讀終態）"
                      : "外部點交完成，案件已結案鎖定（唯讀）"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              終態案件不可再修改、上傳照片或新增進度；若結案後再發生問題，請開立新關聯案。
            </p>
          </div>
          <Link
            to="/report"
            className="h-9 px-3.5 rounded-lg border border-primary/40 bg-surface hover:bg-primary-light text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0"
          >
            <span className="material-symbols-outlined !text-[15px]">add_circle</span>
            <span>結案後開新關聯案</span>
          </Link>
        </div>
      )}
      </section>

      {/* 浮動操作提示 Dialog（30 秒自動清除，亦可手動關閉） */}
      {(msg || error) && (
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
          {msg && (
            <div
              role="status"
              className="pointer-events-auto bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
            >
              <span className="material-symbols-outlined text-success !text-[20px] shrink-0 mt-0.5">
                check_circle
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-success">{msg}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">30 秒後自動關閉</div>
              </div>
              <button
                type="button"
                onClick={() => setMsg(null)}
                aria-label="關閉提示"
                className="text-ink-muted hover:text-ink p-0.5 shrink-0"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="pointer-events-auto bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-ink flex items-start gap-2.5"
            >
              <span className="material-symbols-outlined text-danger !text-[20px] shrink-0 mt-0.5">
                error
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-danger">{error}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">30 秒後自動關閉</div>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="關閉錯誤"
                className="text-ink-muted hover:text-ink p-0.5 shrink-0"
              >
                <span className="material-symbols-outlined !text-[18px]">close</span>
              </button>
            </div>
          )}
        </div>
      )}

      {returnDecision && (
        <div className="bg-warning-bg/70 border-l-4 border-warning rounded-r-xl p-4 text-sm">
          <div className="font-bold text-warning">
            曾退回重做（Rework）— <span className="font-mono-num">{returnDecision.decided_at}</span>
          </div>
          <div className="text-ink mt-1">
            原因：{returnDecision.rework_reason ?? "-"}｜說明：{returnDecision.reason ?? "-"}
          </div>
        </div>
      )}

      {/* Main Split Layout (Stitch D4: Left 58% Content & Photos / Right 42% Processing & Logs) */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* 左欄：內容、位置、現場照片、進度紀錄 */}
        <section className="w-full lg:w-[58%] flex flex-col gap-4">
          {/* 1. 位置與區域、問題與處置說明、處理資訊（整合卡片） */}
          <div className="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-5">
            {/* 位置與區域 */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[20px]">location_on</span>
                  <span>位置與區域</span>
                </h2>
                {canEditInfo && (
                  <button
                    type="button"
                    onClick={() => {
                      const primaryLoc = c.locations?.find((l: any) => l.is_primary) ?? c.locations?.[0] ?? null;
                      setEditLocationId(primaryLoc?.location_id ?? "");
                      setEditLocationDetail(c.location_detail ?? "");
                      setLocQuery("");
                      setEditingLocation(true);
                      if (allLocations.length === 0) {
                        listLocations()
                          .then((locs) => {
                            setAllLocations(locs);
                            if (!primaryLoc?.location_id && c.primary_location_name) {
                              const matched = locs.find(
                                (l) =>
                                  l.name === c.primary_location_name ||
                                  `${l.drawing_code ?? ""} ${l.name}`.trim() === c.primary_location_name,
                              );
                              if (matched) setEditLocationId(matched.id);
                            }
                          })
                          .catch(() => {});
                      } else if (!primaryLoc?.location_id && c.primary_location_name) {
                        const matched = allLocations.find(
                          (l) =>
                            l.name === c.primary_location_name ||
                            `${l.drawing_code ?? ""} ${l.name}`.trim() === c.primary_location_name,
                        );
                        if (matched) setEditLocationId(matched.id);
                      }
                    }}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined !text-[15px]">edit</span>
                    <span>編輯</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm">
                {(() => {
                  const primaryLoc = c.locations?.find((l: any) => l.is_primary) ?? c.locations?.[0] ?? null;
                  const primaryLabel =
                    c.primary_location_name ||
                    (primaryLoc
                      ? [primaryLoc.drawing_code, primaryLoc.location_name].filter(Boolean).join(" ")
                      : null);
                  return (
                    <span className="px-3 py-1 rounded-lg bg-primary-light text-primary text-sm font-semibold">
                      {primaryLabel ?? "未指定主要區域"}
                    </span>
                  );
                })()}
                {c.location_detail && (
                  <span className="text-sm text-ink-muted">詳細位置：{c.location_detail}</span>
                )}
              </div>
            </div>

            {/* 問題與處置說明 */}
            <div className="pt-4 border-t border-border/60 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[20px]">description</span>
                  <span>問題與處置說明</span>
                </h2>
                {canEditInfo && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditDesc(c.description ?? "");
                      setEditMethod(c.improvement_method ?? "");
                      setEditRemark(c.remark ?? "");
                      setEditTrade(c.trade_id ?? "");
                      setEditSymptom(c.symptom_id ?? "");
                      setEditCause(c.cause_id ?? "");
                      setEditReporterParty(c.reporter_party_id ?? "我方");
                      setEditPriority(c.priority ?? "general");
                      setEditingProblem(true);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined !text-[15px]">edit</span>
                    <span>編輯</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 text-sm">
                <div>
                  <div className="text-xs text-ink-muted mb-0.5">缺失描述</div>
                  <div className="text-ink font-medium leading-relaxed">{c.description}</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
                  <div>
                    <span className="text-xs text-ink-muted">改善方法：</span>
                    <span className="text-ink">{c.improvement_method ?? "—"}</span>
                  </div>
                  <div>
                    <span className="text-xs text-ink-muted">備註：</span>
                    <span className="text-ink">{c.remark ?? "—"}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-border/60 text-sm">
                <div>
                  <span className="text-xs text-ink-muted block">工種</span>
                  <span className="font-semibold text-ink">{c.trade_id ?? "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">現象</span>
                  <span className="font-semibold text-ink">{c.symptom_id ?? "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">原因</span>
                  <span className="font-semibold text-ink">{c.cause_id ?? "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">提出方</span>
                  <span className="font-semibold text-ink">{c.reporter_party_id ?? "我方"}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">提出日</span>
                  <span className="font-mono-num font-semibold text-ink">
                    {c.reported_at ? String(c.reported_at).slice(0, 10) : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">優先級</span>
                  <span className="font-semibold text-ink">
                    {c.priority === "general" ? "一般" : c.priority === "urgent" ? "急" : c.priority === "low" ? "低" : c.priority}
                  </span>
                </div>
              </div>
            </div>

            {/* 處理資訊 */}
            <div className="pt-4 border-t border-border/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[20px]">engineering</span>
                  <span>處理資訊</span>
                </h2>
                {canEditInfo && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditEngineerId(c.responsible_engineer_id ?? "");
                      setEditContractorPartyId(c.contractor_party_id ?? "");
                      setEditContractorContactId((c.contractor_contact_id ?? "").replace(/[（）()]/g, "").trim());
                      setEditDueDate(c.due_date ? String(c.due_date).slice(0, 10) : "");
                      setEditingProcessing(true);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined !text-[15px]">edit</span>
                    <span>編輯</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
                <div>
                  <span className="text-xs text-ink-muted block">負責工程師</span>
                  <span className="font-semibold text-ink">{c.responsible_engineer_id ?? "未指派"}</span>
                </div>
                {(() => {
                  const matched = contractors.find(
                    (o) => o.id === c.contractor_party_id || o.name === c.contractor_party_id
                  );
                  const contractorDisplayName = matched?.name?.trim() || c.contractor_party_id?.trim() || "—";
                  const contactName = matched?.contact_name?.trim() || c.contractor_contact_id?.trim() || "—";
                  const contactPhone = matched?.contact_phone?.trim() ?? "";
                  return (
                    <>
                      <div>
                        <span className="text-xs text-ink-muted block">承攬商</span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-semibold text-ink">{contractorDisplayName}</span>
                          {(contactPhone || c.contractor_party_id) && (
                            <a
                              href={`tel:${contactPhone || c.contractor_contact_id || "0900000000"}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-primary/40 bg-primary-light/50 text-primary text-[11px] font-semibold hover:bg-primary-light"
                            >
                              <span className="material-symbols-outlined !text-[13px]">call</span>
                              <span>致電</span>
                            </a>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-ink-muted block">承攬負責人 / 聯繫方式</span>
                        <span className="font-semibold text-ink">
                          {contactName}
                          {contactPhone ? ` / ${contactPhone}` : ""}
                        </span>
                      </div>
                    </>
                  );
                })()}
                <div>
                  <span className="text-xs text-ink-muted block">預計改善日</span>
                  <span className="font-mono-num font-semibold text-ink">
                    {c.due_date ? String(c.due_date).slice(0, 10) : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">提交時間</span>
                  <span className="font-mono-num text-ink-muted">
                    {c.submitted_at ? String(c.submitted_at).slice(0, 10) : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">內部／外部結案</span>
                  <span className="font-mono-num text-ink-muted">
                    {c.internally_closed_at ? String(c.internally_closed_at).slice(0, 10) : "—"} /{" "}
                    {c.externally_closed_at ? String(c.externally_closed_at).slice(0, 10) : "—"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 2.5 M3 3 格即時指標卡 */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-sm flex flex-col justify-between">
              <span className="text-xs text-ink-muted">距預計改善日</span>
              <span
                className={`mt-1 text-lg font-bold font-mono-num ${
                  dueDiffDays !== null && dueDiffDays < 0 && !isTerminal
                    ? "text-danger"
                    : "text-primary"
                }`}
              >
                {dueDiffDays === null
                  ? "未排日期"
                  : dueDiffDays < 0
                    ? `逾期 ${Math.abs(dueDiffDays)} 天`
                    : dueDiffDays === 0
                      ? "今天"
                      : `剩 ${dueDiffDays} 天`}
              </span>
            </div>
            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-sm flex flex-col justify-between">
              <span className="text-xs text-ink-muted">提出至今天數</span>
              <span className="mt-1 text-lg font-bold font-mono-num text-ink">
                {daysSinceReported !== null ? `${daysSinceReported} 天` : "—"}
              </span>
            </div>
            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-sm flex flex-col justify-between">
              <span className="text-xs text-ink-muted">卡關中</span>
              <span
                className={`mt-1 text-lg font-bold font-mono-num ${
                  activeBlockers.length > 0 ? "text-[#B12D00]" : "text-ink"
                }`}
              >
                {activeBlockers.length > 0 ? `是 (${activeBlockers.length})` : "否"}
              </span>
            </div>
          </div>

          {/* 3. 現場照片（4 個分組） */}
          <div className="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[20px]">photo_library</span>
                <span>現場照片（共 {activeEvidences.length} 張有效）</span>
              </h2>
              {canEditInfo && (
                <button
                  type="button"
                  onClick={() => setShowUploadModal(true)}
                  className="h-8 px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-medium text-ink inline-flex items-center gap-1 shrink-0"
                >
                  <span className="material-symbols-outlined !text-[15px]">edit</span>
                  <span>編輯</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(["before", "during", "after"] as const).map((ph) => {
                const items = activeEvidences.filter((e: EvidenceItem) => e.phase === ph);
                return (
                  <div key={ph} className="space-y-2.5">
                    <div className="text-xs font-semibold text-ink border-b border-border/60 pb-1.5">
                      {PHASE_LABEL[ph]} ({items.length})
                    </div>
                    <div className="space-y-3">
                      {items.length === 0 ? (
                        <div className="text-xs text-ink-muted py-3">尚無照片</div>
                      ) : (
                        items.map((ev: EvidenceItem) => (
                          <div key={ev.id} className="space-y-1.5">
                            <EvidenceImage
                              evidenceId={ev.id}
                              alt={ev.caption ?? ph}
                              onClick={() => setLightboxPhoto(ev)}
                              className="w-full h-32 object-cover rounded-lg cursor-zoom-in hover:opacity-95 transition-opacity"
                            />
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-ink-muted truncate">{ev.caption || "無說明"}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  title="設為代表照片"
                                  onClick={async () => {
                                    await updateEvidenceLink(ev.id, {
                                      case_id: c.id,
                                      is_representative: !ev.is_representative,
                                    });
                                    load();
                                  }}
                                  className={ev.is_representative ? "text-warning font-bold" : "text-ink-muted"}
                                >
                                  {ev.is_representative ? "★" : "☆"}
                                </button>
                                {canUploadPhoto && (
                                  <button
                                    type="button"
                                    title="移除或作廢照片"
                                    onClick={() => {
                                      setPhotoActionTarget(ev);
                                      setPhotoActionMode("unlink");
                                      setPhotoActionReason("");
                                    }}
                                    className="text-ink-muted hover:text-danger p-0.5 rounded transition-colors"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 上傳照片（僅新建立／處理中開放，送審與結案後鎖定） */}
            {canUploadPhoto ? (
              <div className="pt-3 border-t border-border/60 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(true)}
                  className="h-9 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <span className="material-symbols-outlined !text-[16px]">add_a_photo</span>
                  <span>上傳照片</span>
                </button>
              </div>
            ) : (
              <div className="pt-2 border-t border-border/60 text-xs text-ink-muted">
                目前狀態已鎖定照片異動（僅「新建立／處理中」可上傳或移除照片）。
              </div>
            )}

            {annotatingUpload && uploadPreviewUrl && (
              <PhotoAnnotator
                open={true}
                imageUrl={uploadPreviewUrl}
                initialData={uploadAnnotation}
                defaultLocationCode={c.primary_location_name ?? c.case_no}
                onCancel={() => setAnnotatingUpload(false)}
                onSave={async (data) => {
                  setUploadAnnotation(data);
                  if (data.annotatedDataUrl) {
                    setUploadPreviewUrl(data.annotatedDataUrl);
                    try {
                      const res = await fetch(data.annotatedDataUrl);
                      const blob = await res.blob();
                      const baseName = (uploadFile?.name || "annotated.jpg").replace(/\.[^.]+$/, "");
                      setUploadFile(new File([blob], `${baseName}_annotated.jpg`, { type: "image/jpeg" }));
                    } catch {
                      /* keep original file */
                    }
                  }
                  setAnnotatingUpload(false);
                }}
              />
            )}
          </div>

        </section>

        {/* 右欄：進度紀錄、案件進程與稽核軌跡 */}
        <aside className="w-full lg:w-[42%] flex flex-col gap-4">
          {/* 1. 進度紀錄（一句話回報） */}
          <div className="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="text-base font-semibold text-ink flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">chat</span>
              <span>進度紀錄（一句話回報）</span>
            </h2>
            {canEditFieldWork ? (
            <form onSubmit={handleAddUpdate} className="flex gap-2">
              <input
                type="text"
                value={updateBody}
                onChange={(e) => setUpdateBody(e.target.value)}
                placeholder="輸入現場最新一句話進度..."
                className="h-10 flex-1 border border-border rounded-lg px-3 text-sm bg-surface text-ink"
              />
              <button
                type="submit"
                disabled={busy || !updateBody.trim()}
                className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-40"
              >
                送出
              </button>
            </form>
            ) : (
              <div className="text-xs text-ink-muted">
                目前狀態已鎖定新增進度（僅「處理中」可回報現場進度）。
              </div>
            )}
            <ul className="divide-y divide-border/60 text-sm max-h-80 overflow-y-auto pr-1">
              {(c.updates ?? []).map((u: any) => (
                <li key={u.id} className="py-2.5 flex items-baseline justify-between gap-3">
                  <span className="text-ink">{u.body}</span>
                  <span className="text-xs font-mono-num text-ink-muted shrink-0">
                    {u.entered_by} · {String(u.created_at).slice(0, 16)}
                  </span>
                </li>
              ))}
              {(!c.updates || c.updates.length === 0) && (
                <li className="py-3 text-xs text-ink-muted">尚無進度紀錄</li>
              )}
            </ul>
          </div>

          {/* 2. 案件進程步驟條（6 階段＋卡關整合展開）＋ 分色可篩選稽核軌跡 */}
          <div className="bg-surface border border-border rounded-xl p-5 shadow-sm space-y-4">
            {(() => {
              // 補齊匯入或既有案件的基準建案／結案紀錄，確保每筆案件都有完整生命週期軌跡
              const rawLogs = [...(c.audit_logs ?? [])];
              const hasCreated = rawLogs.some((l: any) => l.action === "created" || l.action === "imported");
              const syntheticLogs: any[] = [];
              if (c.externally_closed_at && !rawLogs.some((l: any) => l.action === "handover_pass")) {
                syntheticLogs.push({
                  id: `syn_ext_${c.id}`,
                  action: "handover_pass",
                  actor_id: "system",
                  occurred_at: c.externally_closed_at,
                  reason: c.source_batch_id ? "外部點交結案（匯入紀錄）" : null,
                });
              }
              if (c.internally_closed_at && !rawLogs.some((l: any) => l.action === "internal_close")) {
                syntheticLogs.push({
                  id: `syn_int_${c.id}`,
                  action: "internal_close",
                  actor_id: "system",
                  new_value: c.cause_id ?? "已驗收",
                  occurred_at: c.internally_closed_at,
                });
              }
              if (c.submitted_at && !rawLogs.some((l: any) => l.new_value === "submitted")) {
                syntheticLogs.push({
                  id: `syn_sub_${c.id}`,
                  action: "status_change",
                  old_value: "processing",
                  new_value: "submitted",
                  actor_id: c.responsible_engineer_id ?? "engineer",
                  occurred_at: c.submitted_at,
                });
              }
              if (!hasCreated) {
                syntheticLogs.push({
                  id: `syn_create_${c.id}`,
                  action: c.source_batch_id ? "imported" : "created",
                  actor_id: c.entered_by ?? (c.source_batch_id ? "Google Sheet 匯入" : c.reporter_party_id ?? "system"),
                  occurred_at: c.reported_at ?? c.created_at ?? "",
                  reason: c.source_batch_id ? "由 Google Sheet 匯入建案" : null,
                });
              }
              const fullLogs = [...rawLogs, ...syntheticLogs].sort((a, b) =>
                String(b.occurred_at ?? "").localeCompare(String(a.occurred_at ?? ""))
              );
              const filteredLogs = fullLogs.filter((log: any) => {
                if (auditFilter === "all") return true;
                return [
                  "created",
                  "imported",
                  "manager_approve_tracking",
                  "manager_reject_return",
                  "manager_void_case",
                  "blocker_start",
                  "blocker_end",
                  "return",
                  "internal_close",
                  "handover_pass",
                  "handover_fail",
                  "status",
                  "status_change",
                ].includes(log.action);
              });

              const hasActiveBlocker = activeBlockers.length > 0;
              const primaryBlocker = activeBlockers[0];
              const isStopped = c.status === "voided" || c.status === "merged";
              const isReturnedTriage = c.status === "returned_triage";
              const stageIndex =
                c.status === "new" || c.status === "pending_triage" || isReturnedTriage || isStopped
                  ? 1
                  : c.status === "processing"
                    ? 2
                    : c.status === "submitted"
                      ? 3
                      : c.status === "internally_closed"
                        ? isInternalSelfClose
                          ? 6
                          : 5
                        : c.status === "externally_closed"
                          ? 6
                          : 1;

              const steps = [
                { key: "created", label: "通報建案" },
                {
                  key: "review",
                  label: isReturnedTriage
                    ? "審核退回"
                    : c.status === "voided"
                      ? "已作廢"
                      : c.status === "merged"
                        ? "已合併"
                        : "審核進入",
                },
                {
                  key: "processing",
                  label: hasActiveBlocker
                    ? `處理中／${primaryBlocker?.reason_category || "卡關"}`
                    : "處理中",
                },
                { key: "submitted", label: "待驗證" },
                { key: "internally_closed", label: "內部結案" },
                { key: "externally_closed", label: isInternalSelfClose ? "免點交" : "外部點交" },
              ];

              const currentStageSummary =
                c.status === "voided"
                  ? "已作廢（終態）"
                  : c.status === "merged"
                    ? "已合併（終態）"
                    : isReturnedTriage
                      ? "[1] 審核退回補件"
                      : c.status === "new" || c.status === "pending_triage"
                        ? "[1] 審核進入（待主管簽核）"
                        : c.status === "processing"
                          ? hasActiveBlocker
                            ? `[2] 處理中／${primaryBlocker?.reason_category || "卡關中"}`
                            : "[2] 處理中（現場追蹤）"
                          : c.status === "submitted"
                            ? "[3] 待內部驗證"
                            : isInternalSelfClose
                              ? "[4] 內部結案（終態）"
                              : c.status === "internally_closed"
                                ? "[4] 內部結案 → 待外部點交"
                                : "[5] 外部點交結案";

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-ink flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-[20px]">history</span>
                      <span>案件進程與稽核軌跡（{fullLogs.length}）</span>
                    </h2>
                    <div className="inline-flex rounded-lg border border-border bg-surface-muted/60 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAuditFilter("all")}
                        className={`px-2 py-1 rounded-md font-medium transition-colors ${
                          auditFilter === "all" ? "bg-primary text-white" : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        全部
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuditFilter("key")}
                        className={`px-2 py-1 rounded-md font-medium transition-colors ${
                          auditFilter === "key" ? "bg-primary text-white" : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        關鍵簽核與卡關
                      </button>
                    </div>
                  </div>

                  {/* 合併後的單一「目前階段 ＋ 卡關可收合詳情」卡片 */}
                  <div
                    className={`rounded-lg border overflow-hidden ${
                      hasActiveBlocker
                        ? "border-orange-300 bg-orange-50/50"
                        : "border-border/60 bg-surface-muted/70"
                    }`}
                  >
                    <div
                      onClick={() => {
                        if (hasActiveBlocker) setBlockerDetailOpen((v) => !v);
                      }}
                      className={`flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 ${
                        hasActiveBlocker ? "cursor-pointer hover:bg-orange-50" : ""
                      }`}
                    >
                      <span className="font-semibold text-ink">
                        目前階段：
                        <span className={hasActiveBlocker ? "text-orange-700" : "text-primary"}>
                          {currentStageSummary}
                        </span>
                      </span>
                      {hasActiveBlocker && (
                        <span className="text-[11px] font-semibold text-orange-700 inline-flex items-center gap-0.5">
                          <span>{blockerDetailOpen ? "收合卡關詳情" : `檢視卡關詳情 (${activeBlockers.length})`}</span>
                          <span className="material-symbols-outlined !text-[15px]">
                            {blockerDetailOpen ? "expand_less" : "expand_more"}
                          </span>
                        </span>
                      )}
                    </div>

                    {hasActiveBlocker && blockerDetailOpen && (
                      <div className="px-3 pb-3 pt-2 space-y-2 border-t border-orange-200/80 text-xs">
                        {activeBlockers.map((b: any) => (
                          <div key={b.id} className="space-y-1">
                            <div className="font-semibold text-ink">
                              原因：{b.reason_category}
                              {b.note && <span className="font-normal text-ink-muted ml-1.5">（{b.note}）</span>}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                              <span>卡在：{b.blocked_by_party_id || b.blocked_by_trade_id || "—"}</span>
                              <span className="font-mono-num">
                                預計可開始日：{b.expected_resume_date ? String(b.expected_resume_date).slice(0, 10) : "—"}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 統一黑色精簡稽核軌跡（含建案與匯入基準紀錄） */}
                  <ul className="divide-y divide-border/60 text-sm max-h-80 overflow-y-auto pr-1">
                    {filteredLogs.map((log: any) => {
                      const isBlockerLog = log.action === "blocker_start" || log.action === "blocker_end";

                      const actionLabel =
                        log.action === "imported"
                          ? "Google Sheet 匯入建案"
                          : log.action === "created"
                            ? "通報建案"
                            : log.action === "status" || log.action === "status_change"
                              ? `狀態變更：${STATUS_LABEL[log.old_value] ?? log.old_value ?? "—"} → ${STATUS_LABEL[log.new_value] ?? log.new_value ?? "—"}`
                              : log.action === "manager_approve_tracking"
                                ? `工程主管確認簽核進入追蹤（指派：${log.new_value ?? "—"}）`
                                : log.action === "manager_reject_return"
                                  ? "簽核退回補件"
                                  : log.action === "manager_void_case"
                                    ? "工程主管作廢案件"
                                    : log.action === "assign"
                                      ? `變更派工設定（${log.new_value ?? "—"}）`
                                      : log.action === "blocker_start"
                                        ? `登記卡關：${log.new_value ?? ""}`
                                        : log.action === "blocker_end"
                                          ? `解除卡關：${log.old_value ?? ""}`
                                          : log.action === "internal_close"
                                            ? `內部結案（原因：${log.new_value ?? "—"}）`
                                            : log.action === "return"
                                              ? "內部退回重工（Rework）"
                                              : log.action === "handover_pass"
                                                ? "外部點交通過（結案鎖定）"
                                                : log.action === "handover_fail"
                                                  ? "外部點交未過（退回重工）"
                                                  : log.action === "handover_added"
                                                    ? "加入點交批次"
                                                    : log.action === "handover_removed"
                                                      ? "移出點交批次"
                                                      : log.action === "handover_cancelled"
                                                        ? "所屬點交批次已取消"
                                                        : log.action === "evidence_upload"
                                                          ? "上傳照片證據"
                                                          : log.action === "visibility_change"
                                                    ? `可見範圍變更：${log.old_value ?? "—"} → ${log.new_value ?? "—"}`
                                                    : log.action === "location_attach"
                                                      ? "綁定正式區域"
                                                      : log.action;

                      return (
                        <li
                          key={log.id}
                          onClick={() => {
                            if (isBlockerLog && activeBlockers.length > 0) setBlockerDetailOpen(true);
                          }}
                          className={`py-2.5 flex items-baseline justify-between gap-3 ${
                            isBlockerLog && activeBlockers.length > 0 ? "cursor-pointer hover:bg-surface-muted/60 rounded px-1 -mx-1" : ""
                          }`}
                        >
                          <div className="flex-1 min-w-0 [overflow-wrap:anywhere]">
                            <div className="text-ink">{actionLabel}</div>
                            {log.reason && (
                              <div className="text-xs text-ink-muted mt-0.5">說明：{log.reason}</div>
                            )}
                          </div>
                          <span className="text-xs font-mono-num text-ink-muted shrink-0">
                            {log.actor_id} · {String(log.occurred_at).slice(0, 16)}
                          </span>
                        </li>
                      );
                    })}
                    {filteredLogs.length === 0 && (
                      <li className="py-3 text-xs text-ink-muted">尚無稽核紀錄</li>
                    )}
                  </ul>
                </>
              );
            })()}
          </div>
        </aside>
      </div>

      {/* Modal 1: 派工（PM） */}
      {showAssign && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowAssign(false)}
        >
          <form
            onSubmit={handleAssign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">
              {c.status === "processing"
                ? `變更派工設定 — ${c.case_no}`
                : `工程主管確認簽核進入追蹤 — ${c.case_no}`}
            </h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  負責工程師 <span className="text-danger">*</span>
                </label>
                <StitchSelect
                  ariaLabel="負責工程師"
                  value={assignEng}
                  onChange={setAssignEng}
                  options={[
                    { value: "eng_1", label: "eng_1（黃俊堅）" },
                    { value: "eng_2", label: "eng_2（黃慶文）" },
                    { value: "eng_3", label: "eng_3（張豪顯）" },
                    { value: "eng_4", label: "eng_4（林志明）" },
                    { value: "eng_5", label: "eng_5（陳冠宇）" },
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  承攬商 <span className="text-danger">*</span>
                </label>
                <StitchSelect
                  ariaLabel="承攬商"
                  value={assignContractor}
                  onChange={setAssignContractor}
                  options={[
                    { value: "", label: "未指定" },
                    ...contractors.map((o) => ({ value: o.id, label: o.name })),
                    ...(assignContractor &&
                    !contractors.some((o) => o.id === assignContractor || o.name === assignContractor)
                      ? [{ value: assignContractor, label: assignContractor }]
                      : []),
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">工種分類</label>
                  <StitchSelect
                    ariaLabel="工種分類"
                    value={assignTrade}
                    onChange={setAssignTrade}
                    options={[
                      { value: "", label: "不變更" },
                      ...TRADES.map((t) => ({ value: t, label: t })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">現象</label>
                  <StitchSelect
                    ariaLabel="現象"
                    value={assignSymptom}
                    onChange={setAssignSymptom}
                    options={[
                      { value: "", label: "不變更" },
                      ...SYMPTOMS.map((s) => ({ value: s, label: s })),
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    預計改善日 <span className="text-danger">*</span>
                  </label>
                  <input
                    type="date"
                    required={c.status !== "processing"}
                    value={assignDue}
                    onChange={(e) => setAssignDue(e.target.value)}
                    className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">優先級</label>
                  <StitchSelect
                    ariaLabel="優先級"
                    value={assignPriority}
                    onChange={setAssignPriority}
                    options={[
                      { value: "urgent", label: "急" },
                      { value: "general", label: "一般" },
                      { value: "low", label: "低" },
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  {c.status === "processing" ? "變更說明（選填）" : "簽核意見（選填）"}
                </label>
                <input
                  type="text"
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                  placeholder="例：確認列入本週追蹤改善"
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAssign(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold"
              >
                確認派工
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: 退回（Rework）對話框 (Stitch D4) */}
      {showReturn && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowReturn(false)}
        >
          <form
            onSubmit={handleReturn}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">
              退回 Case <span className="font-mono-num text-primary">{c.case_no}</span>
            </h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">退回原因類別</label>
                <StitchSelect
                  ariaLabel="退回原因類別"
                  value={reworkReason}
                  onChange={setReworkReason}
                  options={REWORK_REASONS.map((r) => ({ value: r, label: r }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">退回說明</label>
                <textarea
                  rows={3}
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="請說明需重新改善或補件的具體原因..."
                  className="w-full border border-border rounded-lg p-3 bg-surface text-ink"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReturn(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-danger hover:opacity-90 text-white text-sm font-semibold"
              >
                確認退回
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: 登記卡關（M5） */}
      {showBlocker && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowBlocker(false)}
        >
          <form
            onSubmit={handleAddBlocker}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">登記卡關 — {c.case_no}</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">卡關原因</label>
                <StitchSelect
                  ariaLabel="卡關原因"
                  value={blockerReason}
                  onChange={setBlockerReason}
                  options={BLOCKER_REASONS.map((r) => ({ value: r, label: r }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">預計可開始日 *</label>
                <input
                  type="date"
                  required
                  value={blockerDate}
                  onChange={(e) => setBlockerDate(e.target.value)}
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">補充說明</label>
                <textarea
                  rows={2}
                  value={blockerNote}
                  onChange={(e) => setBlockerNote(e.target.value)}
                  placeholder="說明卡關狀況..."
                  className="w-full border border-border rounded-lg p-3 bg-surface text-ink"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBlocker(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-warning text-white text-sm font-semibold"
              >
                確認登記
              </button>
            </div>
          </form>
        </div>
      )}
      {/* 編輯位置與區域 Pop-out 彈窗 */}
      {editingLocation && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingLocation(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">編輯位置與區域 — {c.case_no}</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">主要區域</label>
                <StitchSelect
                  ariaLabel="主要區域"
                  searchable
                  searchPlaceholder="輸入區域編號或名稱搜尋..."
                  value={editLocationId}
                  onChange={setEditLocationId}
                  placeholder="選擇主要區域"
                  options={[
                    { value: "", label: "未指定主要區域" },
                    ...allLocations.map((l) => ({
                      value: l.id,
                      label: l.drawing_code ? `${l.drawing_code} ${l.name}` : l.name,
                    })),
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">詳細位置說明</label>
                <input
                  type="text"
                  value={editLocationDetail}
                  onChange={(e) => setEditLocationDetail(e.target.value)}
                  placeholder="例：穿堂層 N25 柱旁"
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingLocation(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    const primaryLoc = c.locations?.find((l: any) => l.is_primary) ?? c.locations?.[0] ?? null;
                    if (editLocationId && editLocationId !== (primaryLoc?.location_id ?? "")) {
                      await attachCaseLocation(c.id, { location_id: editLocationId, is_primary: true });
                    }
                    if (editLocationDetail !== (c.location_detail ?? "")) {
                      await patchCase(c.id, { location_detail: editLocationDetail });
                    }
                    setEditingLocation(false);
                    setMsg("已更新位置與區域");
                    load();
                  } catch (err) {
                    setError(String((err as Error)?.message ?? err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                儲存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 編輯問題與處置說明 Pop-out 彈窗 */}
      {editingProblem && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingProblem(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-ink">編輯問題與處置說明 — {c.case_no}</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">缺失描述 *</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full border border-border rounded-lg p-2.5 bg-surface text-ink text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">改善方法</label>
                  <input
                    type="text"
                    value={editMethod}
                    onChange={(e) => setEditMethod(e.target.value)}
                    className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">備註</label>
                  <input
                    type="text"
                    value={editRemark}
                    onChange={(e) => setEditRemark(e.target.value)}
                    className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">工種</label>
                  <StitchSelect
                    ariaLabel="工種"
                    value={editTrade}
                    onChange={setEditTrade}
                    options={[
                      { value: "", label: "未指定" },
                      ...TRADES.map((t) => ({ value: t, label: t })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">現象</label>
                  <StitchSelect
                    ariaLabel="現象"
                    value={editSymptom}
                    onChange={setEditSymptom}
                    options={[
                      { value: "", label: "未指定" },
                      ...SYMPTOMS.map((s) => ({ value: s, label: s })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">原因</label>
                  <StitchSelect
                    ariaLabel="原因"
                    value={editCause}
                    onChange={setEditCause}
                    options={[
                      { value: "", label: "未指定" },
                      ...CAUSES.map((cause) => ({ value: cause, label: cause })),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">提出方</label>
                  <StitchSelect
                    ariaLabel="提出方"
                    value={editReporterParty}
                    onChange={setEditReporterParty}
                    options={[
                      { value: "我方", label: "我方" },
                      { value: "乙方", label: "乙方" },
                      { value: "甲方", label: "甲方" },
                      { value: "監造", label: "監造" },
                      { value: "平行包", label: "平行包" },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">優先級</label>
                  <StitchSelect
                    ariaLabel="優先級"
                    value={editPriority}
                    onChange={setEditPriority}
                    options={[
                      { value: "urgent", label: "急" },
                      { value: "general", label: "一般" },
                      { value: "low", label: "低" },
                    ]}
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProblem(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy || !editDesc.trim()}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    await patchCase(c.id, {
                      description: editDesc.trim(),
                      improvement_method: editMethod.trim() || null,
                      remark: editRemark.trim() || null,
                      trade_id: editTrade || null,
                      symptom_id: editSymptom || null,
                      cause_id: editCause || null,
                      reporter_party_id: editReporterParty,
                      priority: editPriority,
                    });
                    setEditingProblem(false);
                    setMsg("已更新問題與處置說明");
                    load();
                  } catch (err) {
                    setError(String((err as Error)?.message ?? err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                儲存變更
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 編輯處理資訊 Pop-out 彈窗 */}
      {editingProcessing && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingProcessing(false)}
        >
          <div
            className="w-full max-w-lg bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">編輯處理資訊 — {c.case_no}</h3>
              <button
                type="button"
                onClick={() => setEditingProcessing(false)}
                className="p-1 rounded-lg hover:bg-surface-muted text-ink-muted"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  負責工程師{!isPM && <span className="ml-1 text-ink-muted font-normal">（僅管理層可調整）</span>}
                </label>
                <StitchSelect
                  ariaLabel="負責工程師"
                  value={editEngineerId}
                  onChange={setEditEngineerId}
                  disabled={!isPM}
                  options={[
                    { value: "", label: "未指派" },
                    { value: "eng_1", label: "eng_1（黃俊堅）" },
                    { value: "eng_2", label: "eng_2（黃慶文）" },
                    { value: "eng_3", label: "eng_3（張豪顯）" },
                    { value: "eng_4", label: "eng_4（林志明）" },
                    { value: "eng_5", label: "eng_5（陳冠宇）" },
                    ...(editEngineerId &&
                    !["eng_1", "eng_2", "eng_3", "eng_4", "eng_5"].includes(editEngineerId)
                      ? [{ value: editEngineerId, label: editEngineerId }]
                      : []),
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">承攬商</label>
                <StitchSelect
                  ariaLabel="承攬商"
                  value={editContractorPartyId}
                  onChange={(nextId) => {
                    setEditContractorPartyId(nextId);
                    const matched = contractors.find((o) => o.id === nextId || o.name === nextId);
                    if (!nextId) {
                      setEditContractorContactId("");
                    } else if (matched) {
                      const contactParts = [
                        matched.contact_name?.trim(),
                        matched.contact_phone?.trim(),
                      ].filter(Boolean);
                      setEditContractorContactId(contactParts.join(" / "));
                    }
                  }}
                  options={[
                    { value: "", label: "未指定" },
                    ...contractors.map((o) => ({ value: o.id, label: o.name })),
                    ...(editContractorPartyId &&
                    !contractors.some((o) => o.id === editContractorPartyId || o.name === editContractorPartyId)
                      ? [{ value: editContractorPartyId, label: editContractorPartyId }]
                      : []),
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">承攬負責人 / 聯繫方式</label>
                <input
                  value={editContractorContactId}
                  onChange={(e) => setEditContractorContactId(e.target.value)}
                  placeholder="承攬負責人姓名或電話"
                  className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">預計改善日</label>
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num transition-colors hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProcessing(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    await patchCase(c.id, {
                      ...(isPM ? { responsible_engineer_id: editEngineerId.trim() || null } : {}),
                      contractor_party_id: editContractorPartyId.trim() || null,
                      contractor_contact_id: editContractorContactId.trim() || null,
                      due_date: editDueDate || null,
                    });
                    setEditingProcessing(false);
                    setMsg("已更新處理資訊");
                    load();
                  } catch (err) {
                    setError(String((err as Error)?.message ?? err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                儲存變更
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 上傳照片 Pop-out 彈窗（共用模組） */}
      <PhotoUploadModal
        open={showUploadModal}
        caseId={c.id}
        caseNo={c.case_no}
        defaultPhase="before"
        locationCode={c.primary_location_name ?? c.case_no}
        onClose={() => setShowUploadModal(false)}
        onUploaded={(ph) => {
          setMsg(`已上傳${PHASE_LABEL[ph]}照片`);
          load();
        }}
        onError={(e) => setError(e)}
      />

      {/* Modal 4: 照片移除 / 作廢防呆確認 */}
      {photoActionTarget && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPhotoActionTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">移除或作廢照片</h3>
            <div className="flex items-center gap-3 p-2.5 rounded-lg bg-canvas border border-border">
              <EvidenceImage
                evidenceId={photoActionTarget.id}
                alt={photoActionTarget.caption ?? "photo"}
                className="w-16 h-16 object-cover rounded shrink-0"
              />
              <div className="text-xs text-ink-muted min-w-0">
                <div className="font-medium text-ink truncate">
                  {photoActionTarget.caption || "無說明照片"}
                </div>
                {photoActionTarget.is_representative ? (
                  <div className="text-warning font-semibold mt-1">
                    ★ 此為代表照片，移除或作廢後將一併取消代表標記
                  </div>
                ) : null}
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${
                  photoActionMode === "unlink"
                    ? "border-primary bg-primary-light/40"
                    : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name="photoActionMode"
                  checked={photoActionMode === "unlink"}
                  onChange={() => setPhotoActionMode("unlink")}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-ink">僅從此案件移除</div>
                  <div className="text-xs text-ink-muted">適合貼錯案件的情況，圖片檔案本身會保留</div>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer ${
                  photoActionMode === "void" ? "border-danger bg-danger-bg/40" : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name="photoActionMode"
                  checked={photoActionMode === "void"}
                  onChange={() => setPhotoActionMode("void")}
                  className="mt-0.5"
                />
                <div>
                  <div className="font-semibold text-danger">作廢此照片</div>
                  <div className="text-xs text-ink-muted">適合拍錯、模糊或無效照片，作廢後將不再顯示</div>
                </div>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">原因說明（選填）</label>
              <input
                type="text"
                value={photoActionReason}
                onChange={(e) => setPhotoActionReason(e.target.value)}
                placeholder={photoActionMode === "void" ? "例如：照片模糊、拍錯位置" : "例如：貼錯案件"}
                className="w-full h-10 border border-border rounded-lg px-3 text-sm bg-surface text-ink"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPhotoActionTarget(null)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    if (photoActionMode === "void") {
                      await voidEvidence(photoActionTarget.id, {
                        reason: photoActionReason.trim() || "作廢",
                      });
                      setMsg("已作廢該照片");
                    } else {
                      await unlinkEvidence(photoActionTarget.id, {
                        case_id: c.id,
                      });
                      setMsg("已從此案件移除照片關聯");
                    }
                    setPhotoActionTarget(null);
                    load();
                  } catch (err) {
                    setError(String((err as Error)?.message ?? err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className={`px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${
                  photoActionMode === "void" ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-hover"
                }`}
              >
                {photoActionMode === "void" ? "確認作廢" : "確認移除"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 結束卡關二次防呆確認彈窗 */}
      <ConfirmDialog
        open={Boolean(endBlockerTarget)}
        title="確認結束此卡關？"
        description={
          endBlockerTarget
            ? `卡關原因：「${endBlockerTarget.reason_category}」。確認障礙已排除並恢復案件正常追蹤？`
            : ""
        }
        confirmLabel="確認結束卡關"
        onCancel={() => setEndBlockerTarget(null)}
        onConfirm={() => {
          if (endBlockerTarget) handleEndBlocker(endBlockerTarget.id);
          setEndBlockerTarget(null);
        }}
      />

      {/* 關卡 1 退回補件 / 作廢彈窗（必填原因） */}
      {rejectMode && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setRejectMode(null)}
        >
          <form
            onSubmit={handleRejectSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className={`text-lg font-bold ${rejectMode === "void" ? "text-danger" : "text-warning"}`}>
              {rejectMode === "void"
                ? `確認作廢案件 — ${c.case_no}`
                : `退回通報補件 — ${c.case_no}`}
            </h3>
            <p className="text-xs text-ink-muted">
              {rejectMode === "void"
                ? "作廢為不可逆終態：完成後本案將鎖定為唯讀，不進入工程追蹤。"
                : "退回後將通知原通報人補齊照片或資訊，補件後再由工程主管重新簽核。"}
            </p>
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                {rejectMode === "void" ? "作廢原因 *" : "退回原因 *"}
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={
                  rejectMode === "void"
                    ? "例：誤報、非本工程契約範圍、重複誤建"
                    : "例：現場照片模糊無法辨識位置，請重拍"
                }
                className="w-full border border-border rounded-lg p-3 bg-surface text-ink text-sm focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectMode(null)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy || !rejectReason.trim()}
                className={`px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${
                  rejectMode === "void" ? "bg-danger hover:opacity-90" : "bg-warning hover:opacity-90"
                }`}
              >
                {rejectMode === "void" ? "確認作廢" : "確認退回"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 內部結案彈窗（必填 cause_id 原因分類） */}
      {showInternalClose && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowInternalClose(false)}
        >
          <form
            onSubmit={handleInternalClose}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">確認內部結案 — {c.case_no}</h3>
            <p className="text-xs text-ink-muted">
              依規格 v0.4，內部結案必填「原因分類（cause_id）」。
              {c.reporter_party_id === "我方" || !c.reporter_party_id
                ? "提出方為我方，內部結案後即為唯讀終態。"
                : "完成後案件將進入待外部點交狀態。"}
            </p>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  原因分類（cause_id） <span className="text-danger">*</span>
                </label>
                <StitchSelect
                  ariaLabel="原因分類"
                  value={closeCause}
                  onChange={setCloseCause}
                  options={CAUSES.map((cause) => ({ value: cause, label: cause }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">結案說明（選填）</label>
                <input
                  type="text"
                  value={closeReason}
                  onChange={(e) => setCloseReason(e.target.value)}
                  placeholder="例：現場複驗合格"
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowInternalClose(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy || !closeCause}
                className="px-4 py-2 rounded-lg bg-success hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50"
              >
                確認內部結案
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 外部點交登記彈窗（通過 / 未過退回，必填簽署人 on_behalf_of） */}
      {handoverMode && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setHandoverMode(null)}
        >
          <form
            onSubmit={handleHandoverSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className={`text-lg font-bold ${handoverMode === "fail" ? "text-danger" : "text-ink"}`}>
              {handoverMode === "pass"
                ? `點交通過（外部結案）— ${c.case_no}`
                : `點交未過（外部退回重工）— ${c.case_no}`}
            </h3>
            <p className="text-xs text-ink-muted">
              {handoverMode === "pass"
                ? "外部結案為不可逆操作：完成後責任正式轉移，本案將鎖定為唯讀終態。"
                : "點交未過或發生二次破壞時，案件將退回「處理中」重新改善，並記錄外部 Rework。"}
            </p>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  簽署人 <span className="text-danger">*</span>
                </label>
                <select required value={handoverSigner} onChange={(e) => setHandoverSigner(e.target.value)} className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink">
                  <option value="">選擇簽署人</option>{handoverSigners.map((s) => <option key={s.signer_contact_id} value={s.signer_contact_id}>{s.name ?? "未命名"}{s.title ? `（${s.title}）` : ""}</option>)}
                </select>
              </div>
              <div><label className="block text-xs font-semibold text-ink mb-1">點交日期 *</label><input type="date" required value={handoverDate} onChange={(e) => setHandoverDate(e.target.value)} className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink" /></div>
              <div><label className="block text-xs font-semibold text-ink mb-1">代登記備註（選填）</label><input value={handoverOnBehalf} onChange={(e) => setHandoverOnBehalf(e.target.value)} className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink" /></div>
              {handoverMode === "fail" && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">未過原因類別 *</label>
                  <StitchSelect
                    ariaLabel="未過原因類別"
                    value={handoverFailReason}
                    onChange={setHandoverFailReason}
                    options={REWORK_REASONS.map((r) => ({ value: r, label: r }))}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">點交備註（選填）</label>
                <input
                  type="text"
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder="例：現場複查確認無滲水"
                  className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHandoverMode(null)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy || !handoverSigner || !handoverDate}
                className={`px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${
                  handoverMode === "fail" ? "bg-danger hover:opacity-90" : "bg-primary hover:bg-primary-hover"
                }`}
              >
                {handoverMode === "pass" ? "確認外部結案" : "確認退回重工"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 合併重複案件彈窗（位置＋描述智慧相似度建議 ＋ 照片影像辨識 TODO） */}
      {showMerge && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowMerge(false)}
        >
          <form
            onSubmit={handleMerge}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col"
          >
            <div>
              <h3 className="text-lg font-bold text-ink">合併重複案件 — {c.case_no}</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                系統已依「相同區域」與「缺失描述相似度」自動排序建議主案；點選即可帶入。
              </p>
            </div>

            {/* TODO: 照片影像相似度比對預留區塊 */}
            <div className="rounded-lg bg-surface-muted/80 border border-dashed border-primary/40 px-3 py-2 text-xs text-ink-muted flex items-center gap-2">
              <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">image_search</span>
              <span>
                <strong className="text-ink">TODO（Phase 2）：</strong>後續將串接現場照片影像辨識（Image Embedding），自動比對同區域相似照片提高重複偵測準確率。
              </span>
            </div>

            <input
              type="text"
              value={mergeQuery}
              onChange={(e) => setMergeQuery(e.target.value)}
              placeholder="搜尋候選案號、區域名稱或描述..."
              className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-sm"
            />

            <div className="border border-border rounded-lg overflow-y-auto max-h-60 divide-y divide-border">
              {loadingCandidates ? (
                <div className="p-4 text-center text-xs text-ink-muted">正在分析相似案件...</div>
              ) : mergeSuggestions.length === 0 ? (
                <div className="p-4 text-center text-xs text-ink-muted">找不到其他候選案件</div>
              ) : (
                mergeSuggestions.map(({ item, sameLocation, descPct }) => {
                  const selected = mergeTargetId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMergeTargetId(item.id)}
                      className={`w-full p-3 text-left transition-colors flex flex-col gap-1 ${
                        selected ? "bg-primary-light/80" : "hover:bg-surface-muted/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono-num text-xs font-bold text-primary">
                            #{item.case_no}
                          </span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-surface border border-border text-ink-muted">
                            {STATUS_LABEL[item.status] ?? item.status}
                          </span>
                          {sameLocation && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-success-bg text-success font-semibold">
                              同區域
                            </span>
                          )}
                          {descPct >= 20 && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-warning-bg text-warning font-semibold">
                              描述相似 {descPct}%
                            </span>
                          )}
                        </div>
                        {selected && (
                          <span className="text-xs font-bold text-primary shrink-0">✓ 已選為主案</span>
                        )}
                      </div>
                      <div className="text-xs font-medium text-ink truncate">
                        {item.primary_location_name || item.location_detail || "未指定區域"} — {item.description}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">或手動輸入主案件 ID *</label>
              <input
                type="text"
                required
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                placeholder="點選上方建議案件自動帶入，或手動輸入 ID"
                className="w-full h-10 border border-border rounded-lg px-3 bg-surface text-ink text-xs font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowMerge(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy || !mergeTargetId.trim()}
                className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                確認合併至此主案
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 照片全螢幕放大燈箱 (Lightbox) */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-4xl w-full flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              aria-label="關閉預覽"
              className="self-end h-9 px-3.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
            >
              關閉
            </button>
            <EvidenceImage
              evidenceId={lightboxPhoto.id}
              alt={lightboxPhoto.caption ?? lightboxPhoto.phase}
              className="max-h-[75vh] w-auto rounded-lg shadow-2xl object-contain bg-black"
            />
            <div className="text-center text-xs text-white/90 space-y-0.5">
              <div className="font-semibold">
                {PHASE_LABEL[lightboxPhoto.phase] ?? lightboxPhoto.phase}
                {lightboxPhoto.caption ? ` · ${lightboxPhoto.caption}` : ""}
              </div>
              <div className="font-mono-num text-white/60">
                {lightboxPhoto.uploaded_by ?? "—"} · {String(lightboxPhoto.uploaded_at ?? "").slice(0, 19)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 選擇簽核判定彈窗（手機版關卡 1 快捷操作） */}
      {showTriageChoice && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowTriageChoice(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">選擇簽核判定 — {c.case_no}</h3>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowTriageChoice(false);
                  setShowAssign(true);
                }}
                className="w-full h-11 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined !text-[18px]">how_to_reg</span>
                <span>確認簽核並派工</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTriageChoice(false);
                  setRejectMode("return");
                  setRejectReason("");
                }}
                className="w-full h-11 px-4 rounded-lg border border-warning/60 bg-surface hover:bg-warning-bg/50 text-warning text-sm font-semibold"
              >
                退回補件
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTriageChoice(false);
                  setShowMerge(true);
                }}
                className="w-full h-11 px-4 rounded-lg border border-border bg-surface hover:bg-surface-muted text-ink text-sm font-semibold"
              >
                判定重複
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTriageChoice(false);
                  setRejectMode("void");
                  setRejectReason("");
                }}
                className="w-full h-11 px-4 rounded-lg border border-danger/50 bg-surface hover:bg-danger-bg/40 text-danger text-sm font-semibold"
              >
                作廢
              </button>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowTriageChoice(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 編輯點交批次彈窗 */}
      {showHandoverManager && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowHandoverManager(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">編輯點交批次</h3>
              <button
                type="button"
                onClick={() => setShowHandoverManager(false)}
                className="p-1 rounded-lg hover:bg-surface-muted text-ink-muted"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="overflow-y-auto space-y-2 pr-1">
              {handoversList.length === 0 ? (
                <div className="text-sm text-ink-muted py-6 text-center">尚無點交批次</div>
              ) : (
                handoversList.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5"
                  >
                    {editingHandoverId === h.id ? (
                      <div className="space-y-2.5 text-sm">
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">批次名稱</label>
                          <input
                            type="text"
                            value={editHandoverName}
                            onChange={(e) => setEditHandoverName(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg border border-border bg-surface text-sm text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">預計點交時間</label>
                          <input
                            type="date"
                            value={editHandoverDate}
                            onChange={(e) => setEditHandoverDate(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg border border-border bg-surface text-sm text-ink font-mono-num"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingHandoverId(null)}
                            className="px-3 py-1.5 rounded-lg border border-border text-xs text-ink hover:bg-surface-muted"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={busy || !editHandoverName.trim()}
                            onClick={async () => {
                              setBusy(true);
                              setError(null);
                              try {
                                await updateHandover(h.id, {
                                  name: editHandoverName.trim(),
                                  planned_date: editHandoverDate || null,
                                });
                                const r = await listHandovers();
                                setHandoversList(r.data ?? []);
                                setEditingHandoverId(null);
                                setMsg("已更新點交批次");
                              } catch (err) {
                                setError(String((err as Error)?.message ?? err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50"
                          >
                            儲存
                          </button>
                        </div>
                      </div>
                    ) : deletingHandoverId === h.id ? (
                      <div className="space-y-2 text-xs">
                        <div className="font-semibold text-danger">
                          確定要刪除「{h.name}」？（不會刪除案件本身）
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDeletingHandoverId(null)}
                            className="px-3 py-1.5 rounded-lg border border-border text-ink hover:bg-surface-muted"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setError(null);
                              try {
                                await deleteHandover(h.id);
                                const r = await listHandovers();
                                setHandoversList(r.data ?? []);
                                setDeletingHandoverId(null);
                                setMsg(`已刪除點交批次「${h.name}」`);
                              } catch (err) {
                                setError(String((err as Error)?.message ?? err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-danger text-white font-semibold disabled:opacity-50"
                          >
                            確認刪除
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-ink truncate">{h.name}</div>
                          <div className="text-xs text-ink-muted font-mono-num">
                            預計點交：{h.planned_date ? String(h.planned_date).slice(0, 10) : "未指定"} ·{" "}
                            {h.total_cases ?? 0} 筆案件
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {c.active_handover_id === h.id ? (
                            <button
                              type="button"
                              disabled={busy || isHardTerminal || h.status !== "planned"}
                              onClick={async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  await removeHandoverCase(h.id, c.id);
                                  const r = await listHandovers();
                                  setHandoversList(r.data ?? []);
                                  setMsg(`已將本案從「${h.name}」移除`);
                                  await load();
                                } catch (err) {
                                  setError(String((err as Error)?.message ?? err));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="h-8 px-2.5 rounded-lg border border-danger/40 bg-surface hover:bg-danger-bg/40 text-xs font-medium text-danger disabled:opacity-50"
                            >
                              刪除
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                busy ||
                                isHardTerminal ||
                                h.status !== "planned" ||
                                Boolean(c.active_handover_id)
                              }
                              onClick={async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  const addRes = await addHandoverCases(h.id, [c.id]);
                                  const r = await listHandovers();
                                  setHandoversList(r.data ?? []);
                                  const rej = addRes.data.rejected?.[0];
                                  if (rej) {
                                    setError(`無法加入：${rej.reason}`);
                                  } else {
                                    setMsg(`已將本案加入「${h.name}」`);
                                    await load();
                                  }
                                } catch (err) {
                                  setError(String((err as Error)?.message ?? err));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="h-8 px-2.5 rounded-lg border border-primary/40 bg-surface hover:bg-primary-light/50 text-xs font-medium text-primary disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted disabled:border-border disabled:hover:bg-surface-muted"
                            >
                              加入
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* M3 手機版底部快捷操作列 */}
      {!isTerminal && (
        <div className="md:hidden fixed bottom-[72px] left-0 right-0 z-30 bg-surface/95 backdrop-blur-sm border-t border-border px-3 py-2 flex items-center gap-2 shadow-sm">
          {isPM && (c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage") ? (
            <button
              type="button"
              onClick={() => setShowTriageChoice(true)}
              className="flex-1 h-11 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined !text-[18px]">how_to_reg</span>
              <span>選擇簽核判定</span>
            </button>
          ) : isPM && c.status === "submitted" ? (
            <>
              <button
                type="button"
                onClick={() => setShowReturn(true)}
                className="flex-1 h-11 rounded-lg border border-danger text-danger bg-danger-bg/40 text-sm font-semibold"
              >
                退回重工
              </button>
              <button
                type="button"
                onClick={() => setShowInternalClose(true)}
                className="flex-1 h-11 rounded-lg bg-success text-white text-sm font-semibold"
              >
                內部結案
              </button>
            </>
          ) : isPM && c.status === "internally_closed" && !isInternalSelfClose ? (
            <>
              <button
                type="button"
                onClick={() => setHandoverMode("fail")}
                className="flex-1 h-11 rounded-lg border border-danger text-danger bg-danger-bg/40 text-sm font-semibold"
              >
                點交未過
              </button>
              <button
                type="button"
                onClick={() => setHandoverMode("pass")}
                className="flex-1 h-11 rounded-lg bg-primary text-white text-sm font-semibold"
              >
                點交通過
              </button>
            </>
          ) : c.status === "processing" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (activeBlockers.length > 0) {
                    setEndBlockerTarget(activeBlockers[0]);
                  } else {
                    setShowBlocker(true);
                  }
                }}
                className={`flex-1 h-11 rounded-lg border text-sm font-semibold inline-flex items-center justify-center gap-1 shadow-sm cursor-pointer transition active:scale-[0.98] ${
                  activeBlockers.length > 0
                    ? "border-amber-600 bg-white text-amber-600 hover:bg-amber-50"
                    : "border-warning/60 bg-white text-warning hover:bg-warning-bg/50"
                }`}
              >
                <span className="material-symbols-outlined !text-[18px]">
                  {activeBlockers.length > 0 ? "lock_open" : "block"}
                </span>
                <span>{activeBlockers.length > 0 ? "結束卡關" : "登記卡關"}</span>
              </button>
              {c.status === "processing" && (
                <button
                  type="button"
                  disabled={activeBlockers.length > 0}
                  title={activeBlockers.length > 0 ? "卡關中無法提交驗證，請先結束卡關" : undefined}
                  onClick={() => navigate(`/cases/${c.id}/submit`)}
                  className="flex-1 h-11 rounded-lg bg-primary text-white text-sm font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined !text-[18px]">task_alt</span>
                  <span>提交驗證</span>
                </button>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
