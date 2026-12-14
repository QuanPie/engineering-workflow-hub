import { Router } from "express";
import { db } from "../db.js";
import { sanitizeGuestCase } from "../services/guestReport.js";
import { actorFromRequest, requireActor, requireRoles } from "../auth.js";
import {
  audit,
  getActiveBlockerCountMap,
  getEvidenceCountsMap,
  getLastActivityMap,
  getPrimaryLocationMetaMap,
  isStaleNeedingReview,
  ts,
} from "../lib/activity.js";
import { updateCaseStatus } from "../services/caseStatus.js";
import {
  HandoverError,
  recordHandoverResults,
  removeCaseFromPlannedHandovers,
  canExternalAccessCase,
} from "../services/handoverService.js";

export const router = Router();

// Authenticated writes use the actor resolved from the request token.
router.use((req, res, next) => {
  const m = (req.method ?? "").toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return next();
  return requireActor(req, res, next);
});

const TERMINAL = new Set(["externally_closed", "merged", "voided"]);

function json(res: any, status = 200, body?: unknown) {
  res.status(status).json(body ?? { ok: true });
}

const updateStatus = updateCaseStatus;

function isPmActor(actor?: string): boolean {
  const a = (actor ?? "pm").trim().toLowerCase();
  return a === "pm" || a === "u_1" || a.startsWith("pm");
}

function actorCanEditCase(actor: string | undefined, c: any): boolean {
  const a = (actor ?? "pm").trim();
  if (isPmActor(a)) return true;
  return Boolean(c && c.responsible_engineer_id && String(c.responsible_engineer_id) === a);
}

function buildTimeline(caseId: string) {
  const items: { at: string; kind: string; label: string; meta?: any }[] = [];
  for (const h of db.prepare("SELECT * FROM case_status_history WHERE case_id = ?").all(caseId) as any[]) {
    items.push({ at: h.changed_at, kind: "status", label: `狀態 ${h.from_status ?? "—"} → ${h.to_status}`, meta: h });
  }
  for (const u of db.prepare("SELECT * FROM case_updates WHERE case_id = ?").all(caseId) as any[]) {
    items.push({ at: u.created_at, kind: "update", label: `進度：${u.body}`, meta: u });
  }
  for (const b of db.prepare("SELECT * FROM case_blockers WHERE case_id = ?").all(caseId) as any[]) {
    items.push({ at: b.started_at ?? b.created_at, kind: "blocker_start", label: `登記卡關：${b.reason_category}`, meta: b });
    if (b.ended_at) items.push({ at: b.ended_at, kind: "blocker_end", label: `結束卡關：${b.reason_category}`, meta: b });
  }
  for (const d of db.prepare("SELECT * FROM case_decisions WHERE case_id = ?").all(caseId) as any[]) {
    items.push({
      at: d.decided_at ?? d.created_at,
      kind: "decision",
      label: `決定：${d.decision}${d.rework_reason ? `（${d.rework_reason}）` : ""}`,
      meta: d,
    });
  }
  for (const e of db
    .prepare(
      `SELECT e.*, el.phase FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
       WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL`,
    )
    .all(caseId) as any[]) {
    items.push({
      at: e.uploaded_at ?? e.created_at,
      kind: "evidence",
      label: `上傳照片（${e.phase}${e.voided ? "，已作廢" : ""}）`,
      meta: e,
    });
  }
  items.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return items;
}

// ---------- list ----------
router.use((req, res, next) => {
  const info = actorFromRequest(req);
  const isReportStep =
    req.method === "POST" && (req.path === "/" || /^\/[^/]+\/locations$/.test(req.path));
  if (req.method !== "GET" && !isReportStep) {
    if (!info) return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
    if (info.external) {
      return res.status(403).json({ error: "forbidden", message: "第三方帳號僅能通報與進行點交簽核" });
    }
  }
  next();
});

router.get("/", requireActor, (req, res) => {
  const { project_id, status, engineer_id, emergency, tab, visibility } = req.query as any;
  const where: string[] = [];
  const params: any[] = [];
  const today = new Date().toISOString().slice(0, 10);

  if (project_id) { where.push("tenant_id = ?"); params.push(project_id); }
  if (visibility) { where.push("visibility = ?"); params.push(visibility); }
  const reqActor = actorFromRequest(req);
  if (!reqActor) {
    where.push("visibility = 'shared'");
  } else if (reqActor.external) {
    where.push(
      `(responsible_engineer_id = ? OR id IN (
        SELECT hc.case_id FROM handover_cases hc
        JOIN handover_assignees ha ON ha.handover_id = hc.handover_id
        WHERE hc.removed_at IS NULL AND ha.engineer_id = ?))`,
    );
    params.push(reqActor.actor, reqActor.actor);
  } else if (reqActor?.role === "engineer") {
    where.push("responsible_engineer_id = ?");
    params.push(reqActor.actor);
  } else if (reqActor?.role === "third_party") {
    where.push("(visibility = 'shared' OR entered_by = 'third_party')");
  }

  if (status) { where.push("status = ?"); params.push(status); }
  if (engineer_id) { where.push("responsible_engineer_id = ?"); params.push(engineer_id); }
  if (emergency === "1" || emergency === "true") {
    where.push("(is_emergency = 1 OR priority IN ('urgent','急'))");
  }

  if (tab === "overdue") {
    where.push("due_date IS NOT NULL AND substr(due_date, 1, 10) < ?");
    where.push("status NOT IN ('externally_closed','merged')");
    params.push(today);
  } else if (tab === "today") {
    where.push("substr(due_date, 1, 10) = ?");
    where.push("status NOT IN ('externally_closed','merged')");
    params.push(today);
  } else if (tab === "returned") {
    where.push(`id IN (SELECT case_id FROM case_decisions WHERE decision = 'return') AND status = 'processing'`);
  } else if (tab === "stale") {
    where.push("status IN ('processing','submitted')");
  } else if (tab === "open") {
    where.push("status NOT IN ('externally_closed','merged')");
  }

  let sql = "SELECT * FROM cases";
  if (where.length) sql += ` WHERE ${where.join(" AND ")}`;
  sql += " ORDER BY updated_at DESC, case_no DESC LIMIT 2000";

  let rows = db.prepare(sql).all(...params) as any[];
  const activityMap = getLastActivityMap();
  const locationMetaMap = getPrimaryLocationMetaMap();
  const blockerCountMap = getActiveBlockerCountMap();
  const evidenceCountMap = getEvidenceCountsMap();
  const handoverMap = new Map<string, { ids: string[]; names: string[] }>();
  for (const row of db
    .prepare(
      `SELECT hc.case_id, h.id AS handover_id, h.name AS handover_name
       FROM handover_cases hc
       JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.in_scope = 1
       ORDER BY h.created_at DESC`,
    )
    .all() as Array<{ case_id: string; handover_id: string; handover_name: string }>) {
    const entry = handoverMap.get(row.case_id) ?? { ids: [], names: [] };
    entry.ids.push(row.handover_id);
    entry.names.push(row.handover_name);
    handoverMap.set(row.case_id, entry);
  }

  if (tab === "stale") {
    rows = rows.filter((c) => isStaleNeedingReview(c, activityMap.get(c.id)));
  }

  const enriched = rows.map((c) => {
    const ev = evidenceCountMap.get(c.id) ?? { before: 0, during: 0, after: 0, other: 0 };
    const locMeta = locationMetaMap.get(c.id);
    return {
      ...c,
      primary_location_name: locMeta?.name ?? null,
      primary_location_code: locMeta?.drawing_code ?? null,
      primary_location_aliases: locMeta?.aliases ?? null,
      active_blocker_count: blockerCountMap.get(c.id) ?? 0,
      before_photo_count: ev.before,
      after_photo_count: ev.after,
      last_activity_at: activityMap.get(c.id) ?? c.created_at,
      handover_ids: handoverMap.get(c.id)?.ids ?? [],
      handover_names: handoverMap.get(c.id)?.names ?? [],
    };
  });

  json(res, 200, { data: enriched, count: enriched.length });
});

function generateCaseNo(c: any): string {
  const nowDate = new Date();
  const yyyy = nowDate.getFullYear();
  const mm = String(nowDate.getMonth() + 1).padStart(2, "0");
  const dd = String(nowDate.getDate()).padStart(2, "0");
  const datePart = `${yyyy}${mm}${dd}`;

  let areaCode = "";
  if (c.location_code && String(c.location_code).trim()) {
    areaCode = String(c.location_code).trim();
  } else if (c.location_id && String(c.location_id).trim()) {
    const loc = db
      .prepare("SELECT drawing_code, name FROM locations WHERE id = ?")
      .get(String(c.location_id).trim()) as any;
    if (loc?.drawing_code) areaCode = String(loc.drawing_code).trim();
  } else if (c.location_detail && String(c.location_detail).trim()) {
    const cleaned = String(c.location_detail).replace(/^區域:\s*/, "").trim();
    const m = cleaned.match(/^([A-Za-z][A-Za-z0-9-]{0,10})\b/);
    if (m) areaCode = m[1];
  }
  areaCode = areaCode.replace(/\s+/g, "") || "NA";

  const prefix = `${datePart}-${areaCode}-`;
  const existing = db
    .prepare("SELECT case_no FROM cases WHERE case_no LIKE ?")
    .all(`${prefix}%`) as { case_no: string }[];

  let maxSeq = 0;
  for (const row of existing) {
    const suffix = row.case_no.slice(prefix.length);
    const n = parseInt(suffix, 10);
    if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

// ---------- create ----------
router.post("/", (req, res) => {
  const creator = actorFromRequest(req);
  const body = req.body ?? {};
  const c = !creator
    ? sanitizeGuestCase(body)
    : { ...body, entered_by: creator.actor };
  if (!c.description || !String(c.description).trim()) {
    return json(res, 422, { error: "validation_failed", message: "description required" });
  }
  const id = `case_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const caseNo = c.case_no ? String(c.case_no).trim() : generateCaseNo(c);
  const now = ts();
  const initialStatus = c.status ?? "new";

  db.prepare(
    `INSERT INTO cases (id, tenant_id, case_no, case_type, trade_id, symptom_id, cause_id, classification_source, priority, initial_due_date, due_date, is_emergency, emergency_suggested, description, improvement_method, remark, status, source_batch_id, external_ref, location_detail, no_before_photo_reason, reporter_party_id, reporter_person_id, occurred_at, reported_at, responsible_engineer_id, contractor_party_id, contractor_contact_id, responsible_party_id, asset_tag, contractor_reported_at, submitted_at, internally_closed_at, externally_closed_at, lifecycle_stage, visibility, entered_by, on_behalf_of, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id, c.tenant_id ?? "t_demo", caseNo, c.case_type ?? "missing",
    c.trade_id ?? null, c.symptom_id ?? null, c.cause_id ?? null, c.classification_source ?? "manual",
    c.priority ?? "general", c.initial_due_date ?? null, c.due_date ?? null,
    c.is_emergency ? 1 : 0, c.emergency_suggested ? 1 : 0, String(c.description).trim(),
    c.improvement_method ?? null, c.remark ?? null, initialStatus,
    c.source_batch_id ?? null, c.external_ref ?? null, c.location_detail ?? null,
    c.no_before_photo_reason ?? null, c.reporter_party_id ?? null, c.reporter_person_id ?? null,
    c.occurred_at ?? null, now, c.responsible_engineer_id ?? null, c.contractor_party_id ?? null,
    c.contractor_contact_id ?? null, c.responsible_party_id ?? null, c.asset_tag ?? null,
    c.contractor_reported_at ?? null, c.submitted_at ?? null, c.internally_closed_at ?? null,
    c.externally_closed_at ?? null, c.lifecycle_stage ?? null, c.visibility ?? "internal",
    c.entered_by ?? null, c.on_behalf_of ?? null, now, now,
  );

  db.prepare("INSERT INTO case_status_history (id, case_id, from_status, to_status, changed_by, changed_at, created_at) VALUES (?,?,?,?,?,?,?)").run(
    `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, id, null, initialStatus, c.entered_by ?? "system", now, now,
  );

  audit(c.entered_by ?? "system", "case", id, "created", null, initialStatus, null);

  const row = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  json(res, 201, { data: row });
});

// ---------- detail ----------
router.get("/:id", requireActor, (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  const viewer = actorFromRequest(req);
  if (!viewer && c.visibility !== "shared") {
    return json(res, 403, { error: "forbidden", message: "需登入後檢視" });
  }
  if (viewer?.external && !canExternalAccessCase(viewer.actor, c.id)) {
    return json(res, 403, { error: "forbidden", message: "僅能檢視派給自己的案件" });
  }

  const locations = db.prepare(
    `SELECT cl.*, l.drawing_code, l.name AS location_name, l.location_type, l.parent_id, l.nearest_location_id
     FROM case_locations cl JOIN locations l ON l.id = cl.location_id
     WHERE cl.case_id = ? AND cl.removed_at IS NULL
     ORDER BY cl.is_primary DESC`,
  ).all(id);

  const updates = db.prepare("SELECT * FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 50").all(id);
  const blockers = db.prepare("SELECT * FROM case_blockers WHERE case_id = ? ORDER BY created_at DESC").all(id);
  const decisions = db.prepare("SELECT * FROM case_decisions WHERE case_id = ? ORDER BY decided_at DESC LIMIT 20").all(id);
  const history = db.prepare("SELECT * FROM case_status_history WHERE case_id = ? ORDER BY created_at DESC").all(id);
  const evidences = db.prepare(
    `SELECT e.*, el.phase, el.is_representative, el.caption, el.sort_order
     FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL
     ORDER BY el.sort_order, e.uploaded_at`,
  ).all(id);
  const related = db.prepare(
    "SELECT * FROM case_relations WHERE case_id = ? OR related_case_id = ?",
  ).all(id, id);
  const audit_logs = db.prepare(
    `SELECT * FROM audit_logs
     WHERE (entity_type = 'case' AND entity_id = ?)
        OR (entity_type IN ('case_decision','case_blocker','evidence','case_location') AND entity_id = ?)
     ORDER BY occurred_at DESC LIMIT 100`,
  ).all(id, id);
  const timeline = buildTimeline(id);

  const primaryLoc = (locations as any[]).find((l) => l.is_primary) ?? (locations as any[])[0] ?? null;
  const primary_location_name = primaryLoc
    ? [primaryLoc.drawing_code, primaryLoc.location_name].filter(Boolean).join(" ")
    : null;

  const handoverRows = db
    .prepare(
      `SELECT hc.handover_id AS id, COALESCE(h.name, CASE WHEN hc.handover_id = 'ho_demo' THEN '舊版示範點交（唯讀）' ELSE hc.handover_id END) AS name, h.status, hc.result, hc.note FROM handover_cases hc LEFT JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND (h.status IS NULL OR h.status != 'cancelled')
       ORDER BY h.created_at DESC`,
    )
    .all(id) as Array<{ id: string; name: string; status: string; result: string | null }>;
  const handover_ids = handoverRows.map((r) => r.id);
  const handover_names = handoverRows.map((r) => r.name);
  const activeHandover = handoverRows.find((r) => r.status === "planned" && r.id !== "ho_demo") ?? null;

  json(res, 200, {
    data: {
      ...c,
      primary_location_name,
      locations,
      updates,
      blockers,
      decisions,
      history,
      evidences,
      related,
      audit_logs,
      timeline,
      handover_ids,
      handover_names,
      active_handover_id: activeHandover?.id ?? null,
      active_handover_name: activeHandover?.name ?? null,
      active_handover_draft_result: activeHandover?.result ?? null,
    },
  });
});

// ---------- default export template: single case export bundle (MVP) ----------
const STATUS_LABEL_SET: Record<string, string> = {
  new: "新案件",
  processing: "處理中",
  submitted: "待內部驗證",
  internally_closed: "待外部確認",
  externally_closed: "已結案",
  merged: "已合併",
  returned: "已退回",
};

router.get("/:id/export", requireActor, (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });

  const locations = db.prepare(
    `SELECT cl.*, l.drawing_code, l.name AS location_name, l.location_type, l.parent_id, l.nearest_location_id
     FROM case_locations cl JOIN locations l ON l.id = cl.location_id
     WHERE cl.case_id = ? AND cl.removed_at IS NULL
     ORDER BY cl.is_primary DESC`,
  ).all(id);

  const evidences = db.prepare(
    `SELECT e.*, el.phase, el.is_representative, el.caption, el.sort_order
     FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL
     ORDER BY el.sort_order, e.uploaded_at`,
  ).all(id);

  const photos = (evidences as any[])
    .filter((e) => ["before", "during", "after"].includes(e.phase) && !e.voided)
    .map((e) => ({
      evidence_id: e.id,
      phase: e.phase,
      is_representative: !!e.is_representative,
      caption: e.caption,
      file_url: `/api/evidence/${encodeURIComponent(e.id)}/file`,
      file_hash: e.file_hash,
      taken_at: e.taken_at,
    }));

  const audit_logs = db.prepare(
    `SELECT * FROM audit_logs
     WHERE (entity_type = 'case' AND entity_id = ?)
        OR (entity_type IN ('case_decision','case_blocker','evidence','case_location') AND entity_id = ?)
     ORDER BY occurred_at DESC LIMIT 100`,
  ).all(id, id);

  const primaryLoc = (locations as any[]).find((l) => l.is_primary) ?? (locations as any[])[0] ?? null;

  const timeline = buildTimeline(id);

  const data = {
    template: "default_v1",
    exported_at: new Date().toISOString(),
    case: {
      case_no: c.case_no,
      case_type: c.case_type,
      description: c.description,
      improvement_method: c.improvement_method,
      remark: c.remark,
      status: c.status,
      status_label: STATUS_LABEL_SET[c.status] ?? c.status,
      priority: c.priority,
      is_emergency: !!c.is_emergency,
      emergency_suggested: !!c.emergency_suggested,
      initial_due_date: c.initial_due_date,
      due_date: c.due_date,
      occurred_at: c.occurred_at,
      reported_at: c.reported_at,
      reporter_party_id: c.reporter_party_id,
      reporter_person_id: c.reporter_person_id,
      responsible_engineer_id: c.responsible_engineer_id,
      contractor_party_id: c.contractor_party_id,
      contractor_contact_id: c.contractor_contact_id,
      responsible_party_id: c.responsible_party_id,
      no_before_photo_reason: c.no_before_photo_reason,
      location: primaryLoc ? { id: primaryLoc.location_id, name: primaryLoc.location_name, drawing_code: primaryLoc.drawing_code, location_type: primaryLoc.location_type } : null,
      location_detail: c.location_detail,
      external_ref: c.external_ref,
      source_batch_id: c.source_batch_id,
    },
    photos,
    timeline,
    audit_logs,
    handover_ids: (
      db
        .prepare(
          `SELECT h.id FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
           WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status != 'cancelled'
           ORDER BY h.created_at DESC`,
        )
        .all(id) as Array<{ id: string }>
    ).map((r) => r.id),
    handover_names: (
      db
        .prepare(
          `SELECT h.name FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
           WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status != 'cancelled'
           ORDER BY h.created_at DESC`,
        )
        .all(id) as Array<{ name: string }>
    ).map((r) => r.name),
  };

  json(res, 200, { data: data });
});

// ---------- update fields (MVP generic patch) ----------
router.patch("/:id", (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  const p = req.body ?? {};
  const actor = (req as any).actorInfo.actor as string;
  const isVisibilityOnly =
    p.visibility !== undefined &&
    Object.keys(p).every((k) => k === "visibility");
  if (TERMINAL.has(c.status) && !isVisibilityOnly) {
    return json(res, 409, { error: "case_locked", message: "已外部結案或合併，不可修改" });
  }
  if (!actorCanEditCase(actor, c)) {
    return json(res, 403, { error: "forbidden", message: "工程師僅可編輯負責自己的案件" });
  }

  const sets: string[] = [];
  const vals: any[] = [];
  const cols: [string, string][] = [
    ["description", "description"], ["improvement_method", "improvement_method"], ["remark", "remark"],
    ["trade_id", "trade_id"], ["symptom_id", "symptom_id"], ["cause_id", "cause_id"],
    ["due_date", "due_date"], ["initial_due_date", "initial_due_date"], ["priority", "priority"],
    ["is_emergency", "is_emergency"], ["no_before_photo_reason", "no_before_photo_reason"],
    ["contractor_reported_at", "contractor_reported_at"],
    ["responsible_party_id", "responsible_party_id"], ["responsible_engineer_id", "responsible_engineer_id"],
    ["contractor_party_id", "contractor_party_id"], ["contractor_contact_id", "contractor_contact_id"],
    ["asset_tag", "asset_tag"], ["lifecycle_stage", "lifecycle_stage"], ["visibility", "visibility"],
    ["location_detail", "location_detail"], ["on_behalf_of", "on_behalf_of"],
  ];
  for (const [key, col] of cols) {
    if (p[key] !== undefined) {
      sets.push(`${col} = ?`);
      vals.push(key === "is_emergency" ? (p[key] ? 1 : 0) : p[key]);
    }
  }
  if (sets.length) {
    if (p.visibility !== undefined && p.visibility !== c.visibility) {
      audit(actor, "case", id, "visibility_change", c.visibility, p.visibility, p.reason ?? null);
    }
    if (p.due_date !== undefined && p.due_date !== c.due_date) {
      audit(actor, "case", id, "due_date_change", c.due_date, p.due_date, p.reason ?? null);
    }
    if (p.responsible_engineer_id !== undefined && p.responsible_engineer_id !== c.responsible_engineer_id) {
      audit(actor, "case", id, "engineer_change", c.responsible_engineer_id, p.responsible_engineer_id, p.reason ?? null);
    }
    if (p.contractor_party_id !== undefined && p.contractor_party_id !== c.contractor_party_id) {
      audit(actor, "case", id, "contractor_change", c.contractor_party_id, p.contractor_party_id, p.reason ?? null);
    }
    sets.push("updated_at = ?");
    vals.push(ts());
    db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
  }
  const updated = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  json(res, 200, { data: updated });
});

// ---------- dispatch / manager sign-off into tracking: pending_triage|new -> processing (or update processing) ----------
router.post("/:id/assign", requireRoles("pm", "admin"), (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (c.status !== "new" && c.status !== "pending_triage" && c.status !== "returned_triage" && c.status !== "processing") {
    return json(res, 409, { error: "invalid_transition", current: c.status });
  }

  const p = req.body ?? {};
  const now = ts();
  const sets: string[] = ["updated_at = ?"];
  const vals: any[] = [now];
  if (p.responsible_engineer_id !== undefined) { sets.push("responsible_engineer_id = ?"); vals.push(p.responsible_engineer_id); }
  if (p.contractor_party_id !== undefined) { sets.push("contractor_party_id = ?"); vals.push(p.contractor_party_id); }
  if (p.contractor_contact_id !== undefined) { sets.push("contractor_contact_id = ?"); vals.push(p.contractor_contact_id); }
  if (p.responsible_party_id !== undefined) { sets.push("responsible_party_id = ?"); vals.push(p.responsible_party_id); }
  if (p.trade_id !== undefined) { sets.push("trade_id = ?"); vals.push(p.trade_id); }
  if (p.symptom_id !== undefined) { sets.push("symptom_id = ?"); vals.push(p.symptom_id); }
  if (p.improvement_method !== undefined) { sets.push("improvement_method = ?"); vals.push(p.improvement_method); }
  if (p.due_date !== undefined) {
    sets.push("due_date = ?"); vals.push(p.due_date);
    if (!c.initial_due_date) { sets.push("initial_due_date = ?"); vals.push(p.due_date); }
  }
  if (p.priority !== undefined) { sets.push("priority = ?"); vals.push(p.priority); }
  if (p.is_emergency !== undefined) { sets.push("is_emergency = ?"); vals.push(p.is_emergency ? 1 : 0); }
  vals.push(id);
  db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals);

  const actorId = (req as any).actorInfo.actor as string;
  const signoffNote = p.signoff_note ? String(p.signoff_note).trim() : null;
  const isInitialSignoff = c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage";
  if (isInitialSignoff) {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      id,
      "approve",
      "triage",
      null,
      null,
      "assigned",
      null,
      signoffNote ?? "工程主管確認簽核進入追蹤",
      actorId,
      p.on_behalf_of ?? null,
      now,
      now,
      now,
    );
    audit(actorId, "case", id, "manager_approve_tracking", c.status, p.responsible_engineer_id ?? "processing", signoffNote);
  } else {
    audit(actorId, "case", id, "assign", null, p.responsible_engineer_id ?? null, signoffNote);
  }

  const updated = updateStatus(id, "processing", actorId);
  json(res, 200, { data: updated });
});

// ---------- stage 1 reject / void: new|pending_triage -> voided | returned_triage ----------
router.post("/:id/reject", requireRoles("pm", "admin"), (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (c.status !== "new" && c.status !== "pending_triage" && c.status !== "returned_triage") {
    return json(res, 409, { error: "invalid_transition", message: "僅待簽核階段可執行退回或作廢", current: c.status });
  }
  const p = req.body ?? {};
  const action = p.action === "void" ? "void" : "return";
  const reason = String(p.reason ?? "").trim();
  if (!reason) {
    return json(res, 422, { error: "validation_failed", message: "請填寫退回或作廢原因" });
  }

  const now = ts();
  const actorId = (req as any).actorInfo.actor as string;
  const nextStatus = action === "void" ? "voided" : "returned_triage";

  let updated: any;
  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      id,
      action === "void" ? "void" : "return",
      "triage",
      action === "void" ? "主管作廢" : "簽核退回補件",
      null,
      "assigned",
      null,
      reason,
      actorId,
      p.on_behalf_of ?? null,
      now,
      now,
      now,
    );
    audit(actorId, "case_decision", id, action === "void" ? "manager_void_case" : "manager_reject_return", c.status, nextStatus, reason);

    updated = updateStatus(id, nextStatus, actorId);
    if (nextStatus === "voided") {
      removeCaseFromPlannedHandovers(id, actorId, "案件作廢自動移出");
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  json(res, 200, { data: updated });
});

// ---------- submit: processing -> submitted ----------
router.post("/:id/submit", (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (c.status !== "processing") return json(res, 409, { error: "invalid_transition", current: c.status });

  const p = req.body ?? {};
  const subActor = (req as any).actorInfo.actor as string;
  if (!actorCanEditCase(subActor, c)) {
    return json(res, 403, { error: "forbidden", message: "工程師僅可提交負責自己的案件" });
  }
  const noBeforeReason =
    p.no_before_photo_reason !== undefined
      ? String(p.no_before_photo_reason).trim() || null
      : c.no_before_photo_reason;

  if (p.no_before_photo_reason !== undefined || p.contractor_reported_at !== undefined) {
    const sets: string[] = ["updated_at = ?"];
    const vals: any[] = [ts()];
    if (p.no_before_photo_reason !== undefined) {
      sets.push("no_before_photo_reason = ?");
      vals.push(noBeforeReason);
    }
    if (p.contractor_reported_at !== undefined) {
      sets.push("contractor_reported_at = ?");
      vals.push(p.contractor_reported_at || null);
    }
    vals.push(id);
    db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
  }

  const before = db.prepare(
    `SELECT e.id, el.phase FROM evidence_links el JOIN evidences e ON e.id = el.evidence_id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.phase = 'before' AND el.removed_at IS NULL AND e.voided = 0`,
  ).all(id);
  const after = db.prepare(
    `SELECT e.id, el.phase FROM evidence_links el JOIN evidences e ON e.id = el.evidence_id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.phase = 'after' AND el.removed_at IS NULL AND e.voided = 0`,
  ).all(id);

  const hasBefore = before.length > 0 || !!noBeforeReason;
  const hasAfter = after.length > 0;
  if (!hasBefore) return json(res, 422, { error: "missing_evidence", message: "缺少改善前照片或改善前照片略過理由", missing: ["before"] });
  if (!hasAfter) return json(res, 422, { error: "missing_evidence", message: "缺少改善後照片", missing: ["after"] });

  const updated = updateStatus(id, "submitted", subActor);
  json(res, 200, { data: updated });
});

// ---------- internal close: submitted -> internally_closed ----------
router.post("/:id/internal-close", requireRoles("pm", "admin"), (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (c.status !== "submitted") return json(res, 409, { error: "invalid_transition", current: c.status });
  const p = req.body ?? {};
  const actor = (req as any).actorInfo.actor as string;
  const causeId = p.cause_id ?? c.cause_id;
  if (!causeId) return json(res, 422, { error: "validation_failed", message: "內部結案需要 cause_id（原因分類）" });
  if (causeId !== c.cause_id) {
    db.prepare("UPDATE cases SET cause_id = ?, updated_at = ? WHERE id = ?").run(causeId, ts(), id);
  }

  db.prepare(
    `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    id,
    "approve",
    "internal",
    null,
    null,
    "assigned",
    null,
    p.reason ?? null,
    actor,
    p.on_behalf_of ?? null,
    ts(),
    ts(),
    ts(),
  );
  audit(actor, "case_decision", id, "internal_close", null, String(causeId), p.reason ?? null);

  const updated = updateStatus(id, "internally_closed", actor);
  json(res, 200, { data: updated });
});

// ---------- return / rework: submitted -> processing ----------
router.post("/:id/return", requireRoles("pm", "admin"), (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (c.status !== "submitted") return json(res, 409, { error: "invalid_transition", current: c.status });

  const p = req.body ?? {};
  const actor = (req as any).actorInfo.actor as string;
  const now = ts();
  db.prepare(
    `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, id, "return", "internal", p.rework_reason ?? null,
    p.attributed_party_id ?? c.responsible_party_id, p.attribution_status ?? "assigned", null, p.reason ?? null,
    actor, p.on_behalf_of ?? null, now, now, now,
  );
  audit(actor, "case_decision", id, "return", null, "processing", p.reason ?? p.rework_reason ?? null);

  const updated = updateStatus(id, "processing", actor);
  json(res, 200, { data: updated });
});

// ---------- handover / externally close: internally_closed -> externally_closed (via planned handover) ----------
router.post("/:id/handover", requireRoles("pm", "admin"), (req, res) => {
  const id = req.params.id;
  const p = req.body ?? {};
  if (!p.handover_id) return json(res, 422, { error: "validation_failed", message: "handover_id required" });
  if (String(p.handover_id) === "ho_demo") return json(res, 422, { error: "invalid_handover", message: "ho_demo 不可用於新的點交登記" });
  const valid = db.prepare(`SELECT h.status, hc.in_scope, hc.removed_at FROM handovers h JOIN handover_cases hc ON hc.handover_id=h.id WHERE h.id=? AND hc.case_id=?`).get(String(p.handover_id), id) as { status: string; in_scope: number; removed_at: string | null } | undefined;
  if (!valid) return json(res, 422, { error: "invalid_handover", message: "點交批次不存在或案件不在批次內" });
  if (valid.status !== "planned" || valid.in_scope !== 1 || valid.removed_at) return json(res, 409, { error: "handover_locked", message: "點交批次未預定或案件已不在有效範圍" });
  try {
    recordHandoverResults(
      String(p.handover_id),
      [
        {
          case_id: id,
          result: p.result === "fail" ? "fail" : "pass",
          note: p.reason,
          rework_reason: p.rework_reason,
        },
      ],
      String(p.signer_contact_id ?? ""),
      (req as any).actorInfo.actor,
      "complete",
      { handoverDate: p.handover_date, onBehalfOf: p.on_behalf_of },
    );
  } catch (err) {
    if (err instanceof HandoverError) {
      return json(res, err.status, { error: err.code, message: err.message, details: err.detail });
    }
    throw err;
  }
  json(res, 200, { data: db.prepare("SELECT * FROM cases WHERE id = ?").get(id) });
});

// ---------- merge duplicate ----------
router.post("/:id/merge", (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (TERMINAL.has(c.status)) return json(res, 409, { error: "case_locked", message: "已外部結案或合併" });
  const p = req.body ?? {};
  const dupId = p.duplicate_of_case_id;
  if (!dupId) return json(res, 422, { error: "validation_failed", message: "duplicate_of_case_id required" });

  const actorId = (req as any).actorInfo.actor as string;
  let updated: any;
  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO case_relations (id, case_id, related_case_id, relation_type, created_at) VALUES (?,?,?,?,?)").run(
      `rel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, id, dupId, "duplicate_of", ts(),
    );
    updated = updateStatus(id, "merged", actorId);
    removeCaseFromPlannedHandovers(id, actorId, "案件合併自動移出");
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  json(res, 200, { data: updated });
});

// ---------- progress update (case_updates) ----------
router.post("/:id/updates", (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (TERMINAL.has(c.status)) return json(res, 409, { error: "case_locked", message: "已外部結案或合併，不可新增進度" });
  const p = req.body ?? {};
  const updActor = (req as any).actorInfo.actor as string;
  if (!actorCanEditCase(updActor, c)) {
    return json(res, 403, { error: "forbidden", message: "工程師僅可編輯負責自己的案件" });
  }
  if (!p.body || !String(p.body).trim()) return json(res, 422, { error: "validation_failed", message: "updates.body required" });

  const updId = `upd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();
  db.prepare(
    "INSERT INTO case_updates (id, case_id, body, visibility, entered_by, on_behalf_of, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
  ).run(updId, id, String(p.body).trim(), p.visibility ?? c.visibility, updActor, p.on_behalf_of ?? null, now, now);
  db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
  json(res, 201, { data: { id: updId, case_id: id, body: String(p.body).trim(), created_at: now } });
});

// ---------- blockers ----------
router.post("/:id/blockers", (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (c.status !== "processing") return json(res, 409, { error: "invalid_state", message: "僅處理中可登記卡關", current: c.status });
  const p = req.body ?? {};
  const blkActor = (req as any).actorInfo.actor as string;
  if (!actorCanEditCase(blkActor, c)) {
    return json(res, 403, { error: "forbidden", message: "工程師僅可編輯負責自己的案件" });
  }
  if (!p.reason_category) return json(res, 422, { error: "validation_failed", message: "reason_category required" });

  const bId = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();
  db.prepare(
    `INSERT INTO case_blockers (id, case_id, reason_category, blocked_by_party_id, blocked_by_trade_id, started_at, expected_resume_date, ended_at, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,NULL,?,?,?)`,
  ).run(bId, id, p.reason_category, p.blocked_by_party_id ?? null, p.blocked_by_trade_id ?? null, now, p.expected_resume_date ?? null, p.note ?? null, now, now);
  db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
  audit(blkActor, "case_blocker", id, "blocker_start", null, p.reason_category, p.note ?? null);
  json(res, 201, {
    data: {
      id: bId,
      case_id: id,
      reason_category: p.reason_category,
      blocked_by_party_id: p.blocked_by_party_id ?? null,
      blocked_by_trade_id: p.blocked_by_trade_id ?? null,
      expected_resume_date: p.expected_resume_date ?? null,
      note: p.note ?? null,
      started_at: now,
    },
  });
});

// ---------- end blocker: set ended_at ----------
router.post("/:id/blockers/:bid/end", (req, res) => {
  const id = req.params.id;
  const bid = req.params.bid;
  const b = db.prepare("SELECT * FROM case_blockers WHERE id = ? AND case_id = ?").get(bid, id) as any;
  if (!b) return json(res, 404, { error: "not_found" });
  if (b.ended_at) return json(res, 409, { error: "already_ended" });
  const blkEndActor = (req as any).actorInfo.actor as string;
  const blkEndCase = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!actorCanEditCase(blkEndActor, blkEndCase)) {
    return json(res, 403, { error: "forbidden", message: "工程師僅可編輯負責自己的案件" });
  }
  const now = ts();
  db.prepare("UPDATE case_blockers SET ended_at = ?, updated_at = ? WHERE id = ?").run(now, now, bid);
  db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
  audit(blkEndActor, "case_blocker", id, "blocker_end", b.reason_category, null, null);
  json(res, 200, { data: { ...b, ended_at: now } });
});

// ---------- evidence link ----------
router.post("/:id/evidence-links", (req, res) => {
  const id = req.params.id;
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as any;
  if (!c) return json(res, 404, { error: "not_found" });
  if (TERMINAL.has(c.status)) return json(res, 409, { error: "case_locked", message: "已外部結案或合併" });
  const p = req.body ?? {};
  const evActor = (req as any).actorInfo.actor as string;
  if (!actorCanEditCase(evActor, c)) {
    return json(res, 403, { error: "forbidden", message: "工程師僅可編輯負責自己的案件" });
  }
  if (!p.evidence_id) return json(res, 422, { error: "validation_failed", message: "evidence_id required" });
  const phase = ["before", "during", "after", "other"].includes(p.phase) ? p.phase : "other";
  db.prepare(
    `INSERT INTO evidence_links (evidence_id, target_type, target_id, phase, is_representative, caption, sort_order, removed_at, removed_by)
     VALUES (?,?,?,?,?,?,?,NULL,NULL)
     ON CONFLICT(evidence_id, target_type, target_id)
     DO UPDATE SET phase = excluded.phase, is_representative = excluded.is_representative, caption = excluded.caption, removed_at = NULL, removed_by = NULL`,
  ).run(p.evidence_id, "case", id, phase, p.is_representative ? 1 : 0, p.caption ?? null, 0);
  json(res, 201, { data: { evidence_id: p.evidence_id, target_id: id, phase } });
});
