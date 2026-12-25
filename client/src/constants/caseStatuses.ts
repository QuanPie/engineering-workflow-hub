export const CLOSED_STATUSES = ["externally_closed", "merged", "voided"] as const;
export const OPEN_STATUSES = [
  "pending_triage",
  "new",
  "returned_triage",
  "processing",
  "submitted",
  "internally_closed",
] as const;
export const OVERDUE_ELIGIBLE_STATUSES = ["new", "processing"] as const;

const CLOSED_STATUS_SET: ReadonlySet<string> = new Set(CLOSED_STATUSES);
const OPEN_STATUS_SET: ReadonlySet<string> = new Set(OPEN_STATUSES);
const OVERDUE_ELIGIBLE_SET: ReadonlySet<string> = new Set(OVERDUE_ELIGIBLE_STATUSES);

export function isClosedCaseStatus(status: string | null | undefined): boolean {
  return Boolean(status && CLOSED_STATUS_SET.has(status));
}

export function isOpenCaseStatus(status: string | null | undefined): boolean {
  return Boolean(status && OPEN_STATUS_SET.has(status));
}

export function isOverdueEligibleStatus(status: string | null | undefined): boolean {
  return Boolean(status && OVERDUE_ELIGIBLE_SET.has(status));
}

export function isCaseOverdue(
  c: { due_date?: string | null; status?: string | null },
  today: string,
): boolean {
  if (!c.due_date || !isOverdueEligibleStatus(c.status)) return false;
  return String(c.due_date).slice(0, 10) < today;
}

export function getWaitingVerificationDays(
  c: { status?: string | null; submitted_at?: string | null },
  today: string,
): number | null {
  if (c.status !== "submitted" || !c.submitted_at) return null;
  const sub = String(c.submitted_at).slice(0, 10);
  const subMs = new Date(`${sub}T00:00:00Z`).getTime();
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();
  if (Number.isNaN(subMs) || Number.isNaN(todayMs)) return null;
  return Math.max(0, Math.floor((todayMs - subMs) / 86400000));
}

export function isInternalSelfCloseCase(c: {
  status?: string | null;
  reporter_party_id?: string | null;
  active_handover_id?: string | null;
  handover_ids?: string[] | null;
}): boolean {
  if (c.status !== "internally_closed") return false;
  if (c.reporter_party_id?.trim() !== "我方") return false;
  if (c.active_handover_id) return false;
  if (c.handover_ids && c.handover_ids.length > 0) return false;
  return true;
}

export function isEffectivelyClosedCase(c: {
  status?: string | null;
  reporter_party_id?: string | null;
  active_handover_id?: string | null;
  handover_ids?: string[] | null;
}): boolean {
  return isClosedCaseStatus(c.status) || isInternalSelfCloseCase(c);
}

const TRADE_LABEL: Record<string, string> = {
  water: "給排水",
  electric: "水電",
  electrical: "水電",
  hvac: "空調",
  fire: "消防",
  civil: "泥作",
  deco: "裝修",
  arch: "建築",
  struct: "結構",
  general: "一般",
};

export function formatTradeLabel(tradeId: string | null | undefined): string {
  const key = tradeId?.trim();
  if (!key) return "—";
  return TRADE_LABEL[key.toLowerCase()] ?? key;
}

export const EVIDENCE_PHASE_LABEL: Record<string, string> = {
  before: "改善前",
  during: "改善中",
  after: "改善後",
  other: "其他",
};
