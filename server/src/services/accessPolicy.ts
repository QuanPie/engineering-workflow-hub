import type { ActorInfo, Role } from "../auth.js";
import { AppError } from "../lib/appError.js";
import { parseAvatarConfigJson } from "../lib/avatarCatalog.js";
import { DISPATCHED_CASE_STATUSES_SQL, isDispatchedCaseStatus } from "../lib/caseStatuses.js";
import { canExternalAccessCase } from "./handoverService.js";

export function actorInfoFromUserRow(row: {
  id: string;
  role: string;
  display_name?: string | null;
  ui_profile?: string | null;
  avatar_config_json?: string | null;
}): ActorInfo {
  const role: Role =
    row.role === "admin" ||
    row.role === "pm" ||
    row.role === "engineer" ||
    row.role === "third_party" ||
    row.role === "contractor"
      ? row.role
      : "third_party";
  return {
    actor: row.id,
    role,
    display_name: row.display_name ?? null,
    external: role === "third_party" && row.ui_profile === "engineer",
    avatar_config: parseAvatarConfigJson(row.avatar_config_json),
  };
}

export interface CaseAccessSubject {
  id: string;
  status: string;
  visibility?: string | null;
  responsible_engineer_id?: string | null;
  contractor_user_id?: string | null;
  entered_by?: string | null;
}

const INITIAL_REPORT_STATUSES = new Set(["pending_triage", "new", "returned_triage"]);

export function isManagerRole(actor: ActorInfo | null | undefined): boolean {
  return Boolean(actor && (actor.role === "admin" || actor.role === "pm"));
}

export function canViewInternalNotes(actorInfo: ActorInfo | null | undefined): boolean {
  return Boolean(
    actorInfo && (isManagerRole(actorInfo) || (actorInfo.role === "engineer" && !actorInfo.external)),
  );
}

export function buildCaseVisibilityWhere(
  actorInfo: ActorInfo | null,
  tableAlias?: string,
): { sql: string; params: Array<string | number> } {
  const p = tableAlias ? `${tableAlias}.` : "";
  if (!actorInfo) return { sql: "1 = 0", params: [] };
  if (isManagerRole(actorInfo)) return { sql: "1 = 1", params: [] };
  if (actorInfo.external) {
    return {
      sql: `(${p}responsible_engineer_id = ? OR ${p}id IN (SELECT hc.case_id FROM handover_cases hc JOIN handover_assignees ha ON ha.handover_id = hc.handover_id WHERE hc.removed_at IS NULL AND ha.engineer_id = ?))`,
      params: [actorInfo.actor, actorInfo.actor],
    };
  }
  if (actorInfo.role === "engineer") {
    return {
      sql: `(${p}responsible_engineer_id = ? OR ${p}entered_by = ?)`,
      params: [actorInfo.actor, actorInfo.actor],
    };
  }
  if (actorInfo.role === "third_party") {
    return {
      sql: `((${p}visibility IN ('shared', 'public') AND ${p}status IN (${DISPATCHED_CASE_STATUSES_SQL})) OR (${p}entered_by = ? AND ${p}status NOT IN ('merged', 'voided')))`,
      params: [actorInfo.actor],
    };
  }
  if (actorInfo.role === "contractor") {
    return {
      sql: `(${p}contractor_user_id = ? AND ${p}status IN (${DISPATCHED_CASE_STATUSES_SQL}))`,
      params: [actorInfo.actor],
    };
  }
  return { sql: "1 = 0", params: [] };
}

export function canViewCase(actorInfo: ActorInfo | null, c: CaseAccessSubject): boolean {
  if (!actorInfo) return false;
  if (isManagerRole(actorInfo)) return true;
  if (actorInfo.external) return canExternalAccessCase(actorInfo.actor, c.id);
  if (actorInfo.role === "engineer") {
    return Boolean(
      c.responsible_engineer_id === actorInfo.actor || c.entered_by === actorInfo.actor,
    );
  }
  if (actorInfo.role === "third_party") {
    return (
      ((c.visibility === "shared" || c.visibility === "public") && isDispatchedCaseStatus(c.status)) ||
      (c.entered_by === actorInfo.actor && c.status !== "merged" && c.status !== "voided")
    );
  }
  if (actorInfo.role === "contractor") {
    return Boolean(
      c.contractor_user_id &&
        c.contractor_user_id === actorInfo.actor &&
        isDispatchedCaseStatus(c.status),
    );
  }
  return false;
}

export function assertCanViewCase(actorInfo: ActorInfo | null, c: CaseAccessSubject): void {
  if (!canViewCase(actorInfo, c)) {
    throw new AppError(403, "forbidden", "無權限檢視此案件");
  }
}

export function canEditCase(actor: ActorInfo | null | undefined, c: CaseAccessSubject): boolean {
  if (!actor || actor.external) return false;
  if (isManagerRole(actor)) return true;
  if (actor.role === "engineer") {
    return Boolean(
      (c.responsible_engineer_id && c.responsible_engineer_id === actor.actor) ||
        (c.entered_by && c.entered_by === actor.actor),
    );
  }
  if (actor.role === "contractor") {
    return Boolean(
      c.contractor_user_id &&
        c.contractor_user_id === actor.actor &&
        isDispatchedCaseStatus(c.status),
    );
  }
  return false;
}

export function canAttachInitialReportAsset(
  actor: ActorInfo | null | undefined,
  c: CaseAccessSubject,
): boolean {
  if (!actor) return false;
  if (canEditCase(actor, c)) return true;
  return Boolean(c.entered_by === actor.actor && INITIAL_REPORT_STATUSES.has(c.status));
}
