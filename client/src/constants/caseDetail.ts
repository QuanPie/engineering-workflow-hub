export const STATUS_LABEL: Record<string, string> = {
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

export const STATUS_STYLE: Record<string, string> = {
  pending_triage: "bg-surface-muted text-ink-muted border border-border",
  new: "bg-primary-light text-primary",
  returned_triage: "bg-danger-bg text-danger font-semibold",
  processing: "bg-warning-bg text-warning",
  submitted: "bg-primary-light text-primary font-semibold",
  internally_closed: "bg-success-bg text-success",
  externally_closed: "bg-success-bg text-success font-semibold",
  merged: "bg-surface-muted text-ink-muted",
  voided: "bg-neutral-200 text-neutral-600 dark:bg-neutral-800/80 dark:text-neutral-300 font-semibold",
};

export const PHASE_LABEL: Record<string, string> = {
  before: "改善前",
  during: "施作中",
  after: "改善後",
  other: "其他（不匯出）",
};

export const TRADES = ["水", "配電", "電通訊", "空調", "消防", "土水", "裝修", "清潔", "設備", "其他"];
export const SYMPTOMS = ["漏水", "功能異常", "破損", "收尾整理不良", "未施作／遺漏", "其他"];
export const CAUSES = ["施工不良", "工序配合", "二次破壞", "變更", "材料或設備問題", "其他"];
export const BLOCKER_REASONS = ["材料", "業主進場", "其他工種", "等待前置工序", "設計澄清", "天候", "其他"];
export const REWORK_REASONS = ["現場未完成", "品質不符", "照片不清／不足", "工程師誤判", "二次破壞", "其他"];
