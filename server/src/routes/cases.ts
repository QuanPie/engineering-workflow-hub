import { Router, type Request, type Response } from "express";
import { db } from "../db.js";
import { actorFromRequest, requireActor, requireRoles, type ActorInfo } from "../auth.js";
import { AppError } from "../lib/appError.js";
import { HandoverError, recordHandoverResults } from "../services/handoverService.js";
import {
  CaseServiceError,
  addCaseBlocker,
  addCaseUpdate,
  assignCase,
  createCase,
  endCaseBlocker,
  exportCase,
  getCaseDetail,
  internalCloseCase,
  linkCaseEvidence,
  listCases,
  mergeCase,
  patchCase,
  rejectCase,
  returnCase,
  submitCase,
  type ListCasesQuery,
} from "../services/caseService.js";

export const router = Router();

// Authenticated writes use the actor resolved from the request token.
router.use((req, res, next) => {
  const m = (req.method ?? "").toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return next();
  return requireActor(req, res, next);
});

function json(res: Response, status = 200, body?: unknown) {
  res.status(status).json(body ?? { ok: true });
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof CaseServiceError) {
    json(res, err.status, {
      error: err.code,
      ...(err.message ? { message: err.message } : {}),
      ...(err.details ?? {}),
    });
    return;
  }
  if (err instanceof HandoverError) {
    json(res, err.status, { error: err.code, message: err.message, details: err.detail });
    return;
  }
  if (err instanceof AppError) {
    json(res, err.status, { error: err.code, ...(err.message ? { message: err.message } : {}) });
    return;
  }
  throw err;
}

function getActor(req: Request): string {
  return actorFromRequest(req)?.actor ?? "";
}

function getActorInfo(req: Request): ActorInfo {
  const info = req.actorInfo ?? actorFromRequest(req);
  if (!info) throw new CaseServiceError(401, "unauthorized", "需登入後使用此操作");
  return info;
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
  try {
    const result = listCases(req.query as ListCasesQuery, actorFromRequest(req));
    json(res, 200, result);
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- create ----------
router.post("/", (req, res) => {
  try {
    const row = createCase(req.body ?? {}, actorFromRequest(req));
    json(res, 201, { data: row });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- detail ----------
router.get("/:id", requireActor, (req, res) => {
  try {
    const data = getCaseDetail(req.params.id, actorFromRequest(req));
    json(res, 200, { data });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- export ----------
router.get("/:id/export", requireActor, (req, res) => {
  try {
    const data = exportCase(req.params.id, req.actorInfo ?? actorFromRequest(req));
    json(res, 200, { data });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- update fields ----------
router.patch("/:id", (req, res) => {
  try {
    const updated = patchCase(req.params.id, req.body ?? {}, getActorInfo(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- dispatch / manager sign-off ----------
router.post("/:id/assign", requireRoles("pm", "admin"), (req, res) => {
  try {
    const updated = assignCase(req.params.id, req.body ?? {}, getActor(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- stage 1 reject / void ----------
router.post("/:id/reject", requireRoles("pm", "admin"), (req, res) => {
  try {
    const updated = rejectCase(req.params.id, req.body ?? {}, getActor(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- submit ----------
router.post("/:id/submit", (req, res) => {
  try {
    const updated = submitCase(req.params.id, req.body ?? {}, getActorInfo(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- internal close ----------
router.post("/:id/internal-close", requireRoles("pm", "admin"), (req, res) => {
  try {
    const updated = internalCloseCase(req.params.id, req.body ?? {}, getActor(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- return / rework ----------
router.post("/:id/return", requireRoles("pm", "admin"), (req, res) => {
  try {
    const updated = returnCase(req.params.id, req.body ?? {}, getActor(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- handover / externally close ----------
router.post("/:id/handover", requireRoles("pm", "admin", "third_party"), (req, res) => {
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
      [{ case_id: id, result: p.result === "fail" ? "fail" : "pass", note: p.reason, rework_reason: p.rework_reason }],
      String(p.signer_contact_id ?? ""),
      getActor(req),
      "complete",
      { handoverDate: p.handover_date, onBehalfOf: p.on_behalf_of },
    );
    json(res, 200, { data: db.prepare("SELECT * FROM cases WHERE id = ?").get(id) });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- merge duplicate ----------
router.post("/:id/merge", requireRoles("pm", "admin"), (req, res) => {
  try {
    const updated = mergeCase(req.params.id, req.body ?? {}, getActor(req));
    json(res, 200, { data: updated });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- progress update ----------
router.post("/:id/updates", (req, res) => {
  try {
    const data = addCaseUpdate(req.params.id, req.body ?? {}, getActorInfo(req));
    json(res, 201, { data });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- blockers ----------
router.post("/:id/blockers", (req, res) => {
  try {
    const data = addCaseBlocker(req.params.id, req.body ?? {}, getActorInfo(req));
    json(res, 201, { data });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- end blocker ----------
router.post("/:id/blockers/:bid/end", (req, res) => {
  try {
    const data = endCaseBlocker(req.params.id, req.params.bid, getActorInfo(req));
    json(res, 200, { data });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- evidence link ----------
router.post("/:id/evidence-links", (req, res) => {
  try {
    const data = linkCaseEvidence(req.params.id, req.body ?? {}, getActorInfo(req));
    json(res, 201, { data });
  } catch (err) {
    handleError(res, err);
  }
});
