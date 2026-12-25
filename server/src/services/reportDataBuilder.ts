import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ActorInfo } from "../auth.js";
import { UPLOAD_DIR } from "../config.js";
import { db } from "../db.js";
import { getActiveBlockerCountMap, getPrimaryLocationMetaMap, taipeiToday } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { isOverdueEligibleStatus } from "../lib/caseStatuses.js";
import { assertCanViewCase, canViewInternalNotes } from "./accessPolicy.js";
import { getCaseOrThrow, type CaseLocationRow, type CaseRow, type CaseUpdateRow } from "./caseQueryService.js";
import {
  detectImageMime,
  extractSafeUploadFilename,
  parseBoardMetadataJson,
  resolveProjectName,
  type BoardMetadata,
} from "./evidenceService.js";

export type CaseReportMode = "progress" | "closure";

export interface CaseReportSections {
  basicInfo: boolean;
  floorplanPin: boolean;
  watermarkedPhotos: boolean;
  publicProgress: boolean;
  publicComments: boolean;
  auditLogs: boolean;
}

export interface CasePdfRequestInput {
  mode?: unknown;
  sections?: Partial<Record<keyof CaseReportSections, unknown>>;
}

export interface WeeklyPdfRequestInput {
  case_ids?: unknown;
  title?: unknown;
}

export interface ReportPhotoItem {
  id: string;
  phase: string;
  caption: string | null;
  taken_at: string | null;
  board_metadata: BoardMetadata | null;
  data_url: string | null;
}

export interface ReportCommentItem {
  id: string;
  author_display_name: string;
  body: string;
  created_at: string;
  edited_at: string | null;
}

export interface ReportAuditItem {
  id: string;
  actor_id: string;
  entity_type: string;
  action: string;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
  occurred_at: string;
}

export interface CaseReportData {
  kind: "case";
  mode: CaseReportMode;
  project_name: string;
  generated_at: string;
  sections: CaseReportSections;
  case_info: {
    id: string;
    case_no: string;
    case_type: string;
    description: string;
    improvement_method: string | null;
    status: string;
    status_label: string;
    priority: string;
    is_emergency: boolean;
    trade_id: string | null;
    symptom_id: string | null;
    cause_id: string | null;
    responsible_engineer_id: string | null;
    contractor_party_id: string | null;
    contractor_user_id: string | null;
    reported_at: string | null;
    due_date: string | null;
    primary_location_name: string | null;
    location_detail: string | null;
  };
  locations: CaseLocationRow[];
  photos: ReportPhotoItem[];
  public_progress: CaseUpdateRow[];
  public_comments: ReportCommentItem[];
  audit_logs: ReportAuditItem[];
  sign_off_roles: string[];
}

export interface WeeklyReportCaseRow {
  id: string;
  case_no: string;
  status: string;
  status_label: string;
  location_label: string;
  description: string;
  trade_id: string | null;
  priority: string;
  is_emergency: boolean;
  responsible_engineer_id: string | null;
  contractor_user_id: string | null;
  due_date: string | null;
  is_overdue: boolean;
  active_blocker_count: number;
  latest_public_update: string | null;
}

export interface WeeklyReportData {
  kind: "weekly";
  title: string;
  project_name: string;
  generated_at: string;
  today: string;
  summary: {
    total: number;
    emergency_count: number;
    overdue_count: number;
    blocked_count: number;
    by_status: Array<{ status: string; label: string; count: number }>;
  };
  cases: WeeklyReportCaseRow[];
}

const STATUS_LABELS: Record<string, string> = {
  pending_triage: "待確認",
  new: "新建立",
  returned_triage: "退回補件",
  processing: "處理中",
  submitted: "待內部驗證",
  internally_closed: "內部結案",
  externally_closed: "外部結案",
  merged: "已合併",
  voided: "已作廢",
};

const CLOSURE_SIGN_OFF_ROLES = ["提報工程師", "乙方承攬商", "內部主管", "甲方業主"];

function toBoolean(val: unknown, fallback: boolean): boolean {
  return typeof val === "boolean" ? val : fallback;
}

function resolveSections(raw: CasePdfRequestInput["sections"]): CaseReportSections {
  return {
    basicInfo: toBoolean(raw?.basicInfo, true),
    floorplanPin: toBoolean(raw?.floorplanPin, true),
    watermarkedPhotos: toBoolean(raw?.watermarkedPhotos, true),
    publicProgress: toBoolean(raw?.publicProgress, true),
    publicComments: toBoolean(raw?.publicComments, false),
    auditLogs: toBoolean(raw?.auditLogs, false),
  };
}

function readPhotoDataUrl(storagePath: string | null | undefined): string | null {
  const filename = extractSafeUploadFilename(storagePath);
  if (!filename) return null;
  const absPath = join(UPLOAD_DIR, filename);
  if (!existsSync(absPath)) return null;
  try {
    const buf = readFileSync(absPath);
    const detected = detectImageMime(buf);
    if (!detected) return null;
    return `data:${detected.mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export function buildCaseReportData(
  caseId: string,
  rawOpts: CasePdfRequestInput,
  actorInfo: ActorInfo,
): CaseReportData {
  const c = getCaseOrThrow(caseId);
  assertCanViewCase(actorInfo, c);

  const mode: CaseReportMode =
    rawOpts.mode === "closure" || rawOpts.mode === "progress"
      ? rawOpts.mode
      : c.status === "internally_closed" || c.status === "externally_closed"
        ? "closure"
        : "progress";

  const sections = resolveSections(rawOpts.sections);

  const locations = db
    .prepare(
      `SELECT cl.*, l.drawing_code, l.name AS location_name, l.location_type, l.parent_id, l.nearest_location_id
       FROM case_locations cl
       JOIN locations l ON l.id = cl.location_id
       WHERE cl.case_id = ? AND cl.removed_at IS NULL
       ORDER BY cl.is_primary DESC`,
    )
    .all(caseId) as unknown as CaseLocationRow[];

  const primaryLoc = locations.find((l) => l.is_primary) ?? locations[0] ?? null;
  const primaryLocationName = primaryLoc
    ? [primaryLoc.drawing_code, primaryLoc.location_name].filter(Boolean).join(" ").trim()
    : null;

  const photos: ReportPhotoItem[] = sections.watermarkedPhotos
    ? (
        db
          .prepare(
            `SELECT e.id, e.storage_path, e.watermarked_file_path, e.board_metadata_json, e.taken_at,
                    el.phase, el.caption
             FROM evidences e
             JOIN evidence_links el ON el.evidence_id = e.id
             WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL AND e.voided = 0
             ORDER BY el.sort_order, e.uploaded_at`,
          )
          .all(caseId) as Array<{
          id: string;
          storage_path: string;
          watermarked_file_path: string | null;
          board_metadata_json: string | null;
          taken_at: string | null;
          phase: string;
          caption: string | null;
        }>
      ).map((row) => ({
        id: row.id,
        phase: row.phase,
        caption: row.caption ?? null,
        taken_at: row.taken_at ?? null,
        board_metadata: parseBoardMetadataJson(row.board_metadata_json),
        data_url: readPhotoDataUrl(row.watermarked_file_path ?? row.storage_path),
      }))
    : [];

  const publicProgress: CaseUpdateRow[] = sections.publicProgress
    ? (db
        .prepare(
          `SELECT * FROM case_updates
           WHERE case_id = ? AND visibility IN ('shared', 'public')
           ORDER BY created_at ASC`,
        )
        .all(caseId) as unknown as CaseUpdateRow[])
    : [];

  const publicComments: ReportCommentItem[] = sections.publicComments
    ? (
        db
          .prepare(
            `SELECT cc.id, COALESCE(u.display_name, cc.author_id) AS author_display_name,
                    cc.body, cc.created_at, cc.edited_at
             FROM case_comments cc
             LEFT JOIN users u ON u.id = cc.author_id
             WHERE cc.case_id = ? AND cc.deleted_at IS NULL AND cc.visibility = 'public'
             ORDER BY cc.created_at ASC, cc.id ASC`,
          )
          .all(caseId) as unknown as ReportCommentItem[]
      )
    : [];

  const auditLogs: ReportAuditItem[] =
    sections.auditLogs && canViewInternalNotes(actorInfo)
      ? (db
          .prepare(
            `SELECT id, actor_id, entity_type, action, old_value, new_value, reason, occurred_at
             FROM audit_logs
             WHERE (entity_type = 'case' AND entity_id = ?)
                OR (entity_type IN ('case_decision','case_blocker','evidence','case_location') AND entity_id = ?)
                OR (entity_type = 'case_comment' AND entity_id = ? AND COALESCE(old_value, '') != 'internal' AND COALESCE(new_value, '') != 'internal')
             ORDER BY occurred_at ASC
             LIMIT 150`,
          )
          .all(caseId, caseId, caseId) as unknown as ReportAuditItem[])
      : [];

  return {
    kind: "case",
    mode,
    project_name: resolveProjectName(c.tenant_id),
    generated_at: new Date().toISOString().slice(0, 19).replace("T", " "),
    sections,
    case_info: {
      id: c.id,
      case_no: c.case_no,
      case_type: c.case_type,
      description: c.description,
      improvement_method: c.improvement_method,
      status: c.status,
      status_label: STATUS_LABELS[c.status] ?? c.status,
      priority: c.priority,
      is_emergency: Boolean(c.is_emergency),
      trade_id: c.trade_id,
      symptom_id: c.symptom_id,
      cause_id: c.cause_id,
      responsible_engineer_id: c.responsible_engineer_id,
      contractor_party_id: c.contractor_party_id,
      contractor_user_id: c.contractor_user_id,
      reported_at: c.reported_at,
      due_date: c.due_date,
      primary_location_name: primaryLocationName,
      location_detail: c.location_detail,
    },
    locations,
    photos,
    public_progress: publicProgress,
    public_comments: publicComments,
    audit_logs: auditLogs,
    sign_off_roles: mode === "closure" ? [...CLOSURE_SIGN_OFF_ROLES] : [],
  };
}

export function buildWeeklyReportData(
  rawOpts: WeeklyPdfRequestInput,
  actorInfo: ActorInfo,
): WeeklyReportData {
  if (!Array.isArray(rawOpts.case_ids)) {
    throw new AppError(422, "validation_failed", "case_ids 須為陣列");
  }
  const uniqueIds = [
    ...new Set(
      rawOpts.case_ids
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
  if (uniqueIds.length === 0) {
    throw new AppError(422, "validation_failed", "請至少選擇一筆案件");
  }
  if (uniqueIds.length > 100) {
    throw new AppError(422, "validation_failed", "單次週報最多匯出 100 筆案件");
  }

  const caseRows: CaseRow[] = [];
  for (const id of uniqueIds) {
    const c = getCaseOrThrow(id);
    assertCanViewCase(actorInfo, c);
    caseRows.push(c);
  }

  const today = taipeiToday();
  const locMap = getPrimaryLocationMetaMap(uniqueIds);
  const blockerMap = getActiveBlockerCountMap(uniqueIds);
  const placeholders = uniqueIds.map(() => "?").join(",");
  const latestUpdateMap = new Map<string, string>();
  const updateRows = db
    .prepare(
      `SELECT case_id, body, created_at FROM case_updates
       WHERE case_id IN (${placeholders}) AND visibility IN ('shared', 'public')
       ORDER BY created_at DESC`,
    )
    .all(...uniqueIds) as Array<{ case_id: string; body: string; created_at: string }>;
  for (const u of updateRows) {
    if (!latestUpdateMap.has(u.case_id)) {
      latestUpdateMap.set(u.case_id, u.body);
    }
  }

  const statusCounts = new Map<string, number>();
  let emergencyCount = 0;
  let overdueCount = 0;
  let blockedCount = 0;

  const items: WeeklyReportCaseRow[] = caseRows.map((c) => {
    statusCounts.set(c.status, (statusCounts.get(c.status) ?? 0) + 1);
    const isEmergency = Boolean(c.is_emergency || c.priority === "urgent" || c.priority === "急");
    const isOverdue = Boolean(
      c.due_date && isOverdueEligibleStatus(c.status) && String(c.due_date).slice(0, 10) < today,
    );
    const blockers = blockerMap.get(c.id) ?? 0;
    if (isEmergency) emergencyCount += 1;
    if (isOverdue) overdueCount += 1;
    if (blockers > 0) blockedCount += 1;
    const loc = locMap.get(c.id);
    const locationLabel = loc
      ? [loc.drawing_code, loc.name].filter(Boolean).join(" ").trim()
      : c.location_detail ?? "—";

    return {
      id: c.id,
      case_no: c.case_no,
      status: c.status,
      status_label: STATUS_LABELS[c.status] ?? c.status,
      location_label: locationLabel,
      description: c.description,
      trade_id: c.trade_id,
      priority: c.priority,
      is_emergency: isEmergency,
      responsible_engineer_id: c.responsible_engineer_id,
      contractor_user_id: c.contractor_user_id,
      due_date: c.due_date ? String(c.due_date).slice(0, 10) : null,
      is_overdue: isOverdue,
      active_blocker_count: blockers,
      latest_public_update: latestUpdateMap.get(c.id) ?? null,
    };
  });

  const title =
    typeof rawOpts.title === "string" && rawOpts.title.trim()
      ? rawOpts.title.trim().slice(0, 120)
      : "工程案件彙整週報";

  return {
    kind: "weekly",
    title,
    project_name: resolveProjectName(caseRows[0]?.tenant_id),
    generated_at: new Date().toISOString().slice(0, 19).replace("T", " "),
    today,
    summary: {
      total: items.length,
      emergency_count: emergencyCount,
      overdue_count: overdueCount,
      blocked_count: blockedCount,
      by_status: [...statusCounts.entries()].map(([status, count]) => ({
        status,
        label: STATUS_LABELS[status] ?? status,
        count,
      })),
    },
    cases: items,
  };
}
