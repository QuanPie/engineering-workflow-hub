import { useMemo } from "react";
import type { CaseBlockerItem, CaseDetail } from "../types";

export type StageActionTone = "primary" | "success" | "warning" | "danger" | "neutral";

export interface StageActionItem {
  id: string;
  label: string;
  icon: string;
  tone: StageActionTone;
  mutedHint?: boolean;
  onClick: () => void;
}

export interface StageActionHandlers {
  onOpenAssign: () => void;
  onOpenReject: (mode: "void" | "return") => void;
  onOpenMerge: () => void;
  onOpenBlocker: () => void;
  onEndBlocker: (blocker: CaseBlockerItem) => void;
  onEditProcessing: () => void;
  onNavigateSubmit: () => void;
  onMissingEvidence: () => void;
  onOpenReturn: () => void;
  onOpenInternalClose: () => void;
  onOpenHandover: (mode: "pass" | "fail") => void;
  onNavigateHandoverTab: () => void;
}

export interface UseCaseStageActionsInput {
  caseData: CaseDetail | null;
  isPM: boolean;
  canEditFieldWork: boolean;
  isTerminal: boolean;
  isInternalSelfClose: boolean;
  activeBlockers: CaseBlockerItem[];
  hasAfterGate: boolean;
  readyToSubmit: boolean;
  missingAfterPhotoLabel: string;
  defaultSheetTitle: string;
  handlers: StageActionHandlers;
}

export interface CaseStageActionsResult {
  stageTitle: string;
  primaryAction: StageActionItem | null;
  secondaryActions: StageActionItem[];
  missingCheckTargetId: string | null;
  hasRemainingAction: boolean;
}

const EMPTY_RESULT: Omit<CaseStageActionsResult, "stageTitle"> = {
  primaryAction: null,
  secondaryActions: [],
  missingCheckTargetId: null,
  hasRemainingAction: false,
};

function deriveStageActions(input: UseCaseStageActionsInput): CaseStageActionsResult {
  const {
    caseData: c,
    isPM,
    canEditFieldWork,
    isTerminal,
    isInternalSelfClose,
    activeBlockers,
    hasAfterGate,
    readyToSubmit,
    missingAfterPhotoLabel,
    defaultSheetTitle,
    handlers,
  } = input;

  if (!c || isTerminal) {
    return { stageTitle: defaultSheetTitle, ...EMPTY_RESULT };
  }

  if (c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage") {
    if (!isPM) return { stageTitle: "關卡 1：審核操作", ...EMPTY_RESULT };
    return {
      stageTitle: "關卡 1：審核操作",
      primaryAction: {
        id: "assign",
        label: "確認簽核並派工",
        icon: "how_to_reg",
        tone: "primary",
        onClick: handlers.onOpenAssign,
      },
      secondaryActions: [
        { id: "return-triage", label: "退回補件", icon: "undo", tone: "warning", onClick: () => handlers.onOpenReject("return") },
        { id: "merge", label: "判定重複", icon: "content_copy", tone: "neutral", onClick: handlers.onOpenMerge },
        { id: "void", label: "作廢", icon: "cancel", tone: "danger", onClick: () => handlers.onOpenReject("void") },
      ],
      missingCheckTargetId: null,
      hasRemainingAction: true,
    };
  }

  if (c.status === "processing") {
    const hasBlocker = activeBlockers.length > 0;
    const secondaryActions: StageActionItem[] = [];
    if (canEditFieldWork && !hasBlocker) {
      secondaryActions.push({ id: "add-blocker", label: "登記卡關", icon: "block", tone: "warning", onClick: handlers.onOpenBlocker });
    }
    if (isPM) {
      secondaryActions.push(
        { id: "edit-processing", label: "變更派工", icon: "edit", tone: "neutral", onClick: handlers.onEditProcessing },
        { id: "merge", label: "判定重複", icon: "content_copy", tone: "neutral", onClick: handlers.onOpenMerge },
      );
    }

    let primaryAction: StageActionItem | null = null;
    let missingCheckTargetId: string | null = null;
    if (canEditFieldWork) {
      if (hasBlocker) {
        primaryAction = {
          id: "end-blocker",
          label: "結束卡關",
          icon: "lock_open",
          tone: "warning",
          onClick: () => handlers.onEndBlocker(activeBlockers[0]),
        };
      } else if (!hasAfterGate) {
        primaryAction = {
          id: "missing-after-photo",
          label: missingAfterPhotoLabel,
          icon: "add_a_photo",
          tone: "warning",
          mutedHint: true,
          onClick: handlers.onMissingEvidence,
        };
        missingCheckTargetId = "case-photos-section";
      } else {
        primaryAction = {
          id: "submit-verify",
          label: readyToSubmit ? "提交驗證" : "前往補件並提交",
          icon: "task_alt",
          tone: readyToSubmit ? "success" : "primary",
          onClick: handlers.onNavigateSubmit,
        };
      }
    }

    return {
      stageTitle: "關卡 2：例外操作",
      primaryAction,
      secondaryActions,
      missingCheckTargetId,
      hasRemainingAction: Boolean(primaryAction),
    };
  }

  if (c.status === "submitted") {
    if (!isPM) return { stageTitle: "關卡 3：驗證操作", ...EMPTY_RESULT };
    return {
      stageTitle: "關卡 3：驗證操作",
      primaryAction: {
        id: "internal-close",
        label: "內部結案",
        icon: "task_alt",
        tone: "success",
        onClick: handlers.onOpenInternalClose,
      },
      secondaryActions: [
        { id: "return-rework", label: "退回重工", icon: "undo", tone: "danger", onClick: handlers.onOpenReturn },
      ],
      missingCheckTargetId: null,
      hasRemainingAction: true,
    };
  }

  if (c.status === "internally_closed" && !isInternalSelfClose) {
    if (!isPM) return { stageTitle: "關卡 4：點交操作", ...EMPTY_RESULT };
    if (c.active_handover_id) {
      return {
        stageTitle: "關卡 4：點交操作",
        primaryAction: {
          id: "handover-pass",
          label: "點交通過",
          icon: "verified",
          tone: "primary",
          onClick: () => handlers.onOpenHandover("pass"),
        },
        secondaryActions: [
          { id: "handover-fail", label: "點交未過", icon: "cancel", tone: "danger", onClick: () => handlers.onOpenHandover("fail") },
        ],
        missingCheckTargetId: null,
        hasRemainingAction: true,
      };
    }
    return {
      stageTitle: "關卡 4：點交操作",
      primaryAction: {
        id: "handover-tab",
        label: "前往點交模式",
        icon: "inventory_2",
        tone: "primary",
        onClick: handlers.onNavigateHandoverTab,
      },
      secondaryActions: [],
      missingCheckTargetId: null,
      hasRemainingAction: true,
    };
  }

  return { stageTitle: defaultSheetTitle, ...EMPTY_RESULT };
}

export function useCaseStageActions(input: UseCaseStageActionsInput): CaseStageActionsResult {
  return useMemo(() => deriveStageActions(input), [
    input.caseData?.status,
    input.caseData?.active_handover_id,
    input.isPM,
    input.canEditFieldWork,
    input.isTerminal,
    input.isInternalSelfClose,
    input.activeBlockers,
    input.hasAfterGate,
    input.readyToSubmit,
    input.missingAfterPhotoLabel,
    input.defaultSheetTitle,
    input.handlers,
  ]);
}
