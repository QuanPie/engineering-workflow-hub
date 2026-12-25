export const CLOSED_STATUSES = ["externally_closed", "merged", "voided"] as const;
export type ClosedCaseStatus = (typeof CLOSED_STATUSES)[number];

export const OPEN_STATUSES = [
  "pending_triage",
  "new",
  "returned_triage",
  "processing",
  "submitted",
  "internally_closed",
] as const;
export type OpenCaseStatus = (typeof OPEN_STATUSES)[number];

export const OVERDUE_ELIGIBLE_STATUSES = ["new", "processing"] as const;
export type OverdueEligibleStatus = (typeof OVERDUE_ELIGIBLE_STATUSES)[number];

export const INITIAL_CASE_STATUSES = ["new", "pending_triage"] as const;
export type InitialCaseStatus = (typeof INITIAL_CASE_STATUSES)[number];

export const DISPATCHED_CASE_STATUSES = [
  "processing",
  "submitted",
  "internally_closed",
  "externally_closed",
] as const;
export type DispatchedCaseStatus = (typeof DISPATCHED_CASE_STATUSES)[number];

export const ALL_CASE_STATUSES = [...OPEN_STATUSES, ...CLOSED_STATUSES] as const;
export type CaseStatus = (typeof ALL_CASE_STATUSES)[number];

const CLOSED_STATUS_SET: ReadonlySet<string> = new Set(CLOSED_STATUSES);
const OPEN_STATUS_SET: ReadonlySet<string> = new Set(OPEN_STATUSES);
const OVERDUE_ELIGIBLE_SET: ReadonlySet<string> = new Set(OVERDUE_ELIGIBLE_STATUSES);
const INITIAL_CASE_STATUS_SET: ReadonlySet<string> = new Set(INITIAL_CASE_STATUSES);
const DISPATCHED_STATUS_SET: ReadonlySet<string> = new Set(DISPATCHED_CASE_STATUSES);
const ALL_CASE_STATUS_SET: ReadonlySet<string> = new Set(ALL_CASE_STATUSES);

export function isClosedCaseStatus(status: string | null | undefined): boolean {
  return Boolean(status && CLOSED_STATUS_SET.has(status));
}

export function isOpenCaseStatus(status: string | null | undefined): boolean {
  return Boolean(status && OPEN_STATUS_SET.has(status));
}

export function isOverdueEligibleStatus(status: string | null | undefined): boolean {
  return Boolean(status && OVERDUE_ELIGIBLE_SET.has(status));
}

export function isValidInitialCaseStatus(status: string | null | undefined): status is InitialCaseStatus {
  return Boolean(status && INITIAL_CASE_STATUS_SET.has(status));
}

export function isDispatchedCaseStatus(status: string | null | undefined): boolean {
  return Boolean(status && DISPATCHED_STATUS_SET.has(status));
}

export function isValidCaseStatus(status: string | null | undefined): status is CaseStatus {
  return Boolean(status && ALL_CASE_STATUS_SET.has(status));
}

export const CLOSED_STATUSES_SQL = CLOSED_STATUSES.map((s) => `'${s}'`).join(",");
export const OPEN_STATUSES_SQL = OPEN_STATUSES.map((s) => `'${s}'`).join(",");
export const OVERDUE_ELIGIBLE_STATUSES_SQL = OVERDUE_ELIGIBLE_STATUSES.map((s) => `'${s}'`).join(",");
export const DISPATCHED_CASE_STATUSES_SQL = DISPATCHED_CASE_STATUSES.map((s) => `'${s}'`).join(",");
export const ALL_CASE_STATUSES_SQL = ALL_CASE_STATUSES.map((s) => `'${s}'`).join(",");

export function isInternalSelfCloseCase(
  c: { status?: string | null; reporter_party_id?: string | null },
  selfPartyIds: ReadonlySet<string>,
  hasHandoverBatch: boolean,
): boolean {
  if (c.status !== "internally_closed" || hasHandoverBatch) return false;
  const rp = c.reporter_party_id?.trim() ?? "";
  return rp === "我方" || (rp.length > 0 && selfPartyIds.has(rp));
}

export function isEffectivelyClosedCase(
  c: { status?: string | null; reporter_party_id?: string | null },
  selfPartyIds: ReadonlySet<string>,
  hasHandoverBatch: boolean,
): boolean {
  return isClosedCaseStatus(c.status) || isInternalSelfCloseCase(c, selfPartyIds, hasHandoverBatch);
}
