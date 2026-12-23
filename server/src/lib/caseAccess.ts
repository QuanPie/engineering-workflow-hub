import type { ActorInfo } from "../auth.js";
import { canExternalAccessCase } from "../services/handoverService.js";

export interface CaseAccessSubject {
  id: string;
  status: string;
  visibility?: string | null;
  responsible_engineer_id?: string | null;
  entered_by?: string | null;
}

const INITIAL_REPORT_STATUSES = new Set(["pending_triage", "new", "returned_triage"]);

export function isManagerRole(actor: ActorInfo | null | undefined): boolean {
  return Boolean(actor && (actor.role === "admin" || actor.role === "pm"));
}

export function canViewCase(viewer: ActorInfo | null, c: CaseAccessSubject): boolean {
  if (!viewer) return c.visibility === "shared";
  if (isManagerRole(viewer)) return true;
  if (viewer.external) return canExternalAccessCase(viewer.actor, c.id);
  if (viewer.role === "engineer") return c.responsible_engineer_id === viewer.actor;
  if (viewer.role === "third_party") {
    return c.visibility === "shared" || c.entered_by === viewer.actor;
  }
  return false;
}

export function canEditCase(actor: ActorInfo | null | undefined, c: CaseAccessSubject): boolean {
  if (!actor) return false;
  if (isManagerRole(actor)) return true;
  if (actor.external) return false;
  if (actor.role === "engineer") {
    return Boolean(c.responsible_engineer_id && c.responsible_engineer_id === actor.actor);
  }
  return false;
}

export function canAttachInitialReportAsset(actor: ActorInfo | null | undefined, c: CaseAccessSubject): boolean {
  if (!actor) return false;
  if (canEditCase(actor, c)) return true;
  return Boolean(c.entered_by === actor.actor && INITIAL_REPORT_STATUSES.has(c.status));
}
