import { Router, type Request } from "express";
import multer from "multer";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { db, withTx } from "../db.js";
import { actorFromRequest, requireActor } from "../auth.js";
import { UPLOAD_DIR } from "../config.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { isClosedCaseStatus } from "../lib/caseStatuses.js";
import { assertCanViewCase, canEditCase, isManagerRole, type CaseAccessSubject } from "../services/accessPolicy.js";
import {
  extractSafeUploadFilename,
  persistEvidenceUpload,
  removeFileQuietly,
  updateEvidenceWhiteboard,
  VALID_PHASES,
  type UploadedTempFile,
} from "../services/evidenceService.js";

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

export const router = Router();
if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

function removeAllTempFiles(files: UploadedTempFile[]): void {
  for (const item of files) {
    try {
      if (existsSync(item.path)) unlinkSync(item.path);
    } catch {
      /* noop */
    }
  }
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, _file, cb) => {
      cb(null, `${Date.now()}_${randomBytes(4).toString("hex")}.tmp`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});

router.get("/:id/file", (req, res) => {
  const viewer = actorFromRequest(req);
  if (!viewer) return res.status(401).json({ error: "unauthorized" });
  const rows = db
    .prepare(
      `SELECT e.storage_path, e.original_file_path, e.watermarked_file_path,
              c.id, c.status, c.visibility, c.responsible_engineer_id, c.contractor_user_id, c.entered_by
       FROM evidences e
       JOIN evidence_links el ON el.evidence_id = e.id AND el.target_type = 'case' AND el.removed_at IS NULL
       JOIN cases c ON c.id = el.target_id
       WHERE e.id = ? AND e.voided = 0`,
    )
    .all(req.params.id) as unknown as Array<
    CaseAccessSubject & {
      storage_path: string;
      original_file_path: string | null;
      watermarked_file_path: string | null;
    }
  >;
  if (!rows.length) return res.status(404).json({ error: "not_found" });
  let authorizedRow: (typeof rows)[number] | null = null;
  for (const r of rows) {
    try {
      assertCanViewCase(viewer, r);
      authorizedRow = r;
      break;
    } catch {
      /* continue checking other active links */
    }
  }
  if (!authorizedRow) return res.status(404).json({ error: "not_found" });

  const targetPath =
    req.query.variant === "original"
      ? (authorizedRow.original_file_path ?? authorizedRow.storage_path)
      : (authorizedRow.watermarked_file_path ?? authorizedRow.storage_path);
  const filename = extractSafeUploadFilename(targetPath);
  if (!filename) return res.status(404).end();

  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const safeMime = EXT_TO_MIME[ext];
  if (safeMime) res.type(safeMime);
  else {
    res.type("application/octet-stream");
    res.setHeader("Content-Disposition", "attachment");
  }
  createReadStream(join(UPLOAD_DIR, filename)).on("error", () => res.status(404).end()).pipe(res);
});

const uploadFields = upload.fields([
  { name: "file", maxCount: 1 },
  { name: "original_file", maxCount: 1 },
  { name: "watermarked_file", maxCount: 1 },
]);

router.post("/upload", requireActor, uploadFields, async (req, res, next) => {
  const f = req as Request & { file?: UploadedTempFile; files?: Record<string, UploadedTempFile[]> };
  const map = f.files ?? {};
  const single = map.file?.[0] ?? f.file;
  const original = map.original_file?.[0];
  const watermarked = map.watermarked_file?.[0];
  const all = [single, original, watermarked].filter((x): x is UploadedTempFile => Boolean(x));

  try {
    if (!single && !original && !watermarked) {
      return res.status(400).json({ error: "no_file" });
    }
    const data = await persistEvidenceUpload({
      actorInfo: req.actorInfo ?? actorFromRequest(req)!,
      body: (req.body ?? {}) as Record<string, unknown>,
      origFile: original ?? single ?? watermarked!,
      wmFile: watermarked ?? single ?? original!,
      extraFiles: all,
    });
    res.status(201).json({ data });
  } catch (err) {
    removeAllTempFiles(all);
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    next(err);
  }
});

router.put("/:id/whiteboard", requireActor, upload.single("watermarked_file"), async (req, res, next) => {
  const f = (req as Request & { file?: UploadedTempFile }).file;
  try {
    if (!f) return res.status(400).json({ error: "no_file", message: "請提供重新合成的電子小白板圖片" });
    const data = await updateEvidenceWhiteboard({
      evidenceId: req.params.id,
      actorInfo: req.actorInfo ?? actorFromRequest(req)!,
      body: (req.body ?? {}) as Record<string, unknown>,
      file: f,
    });
    res.json({ data });
  } catch (err) {
    removeFileQuietly(f?.path);
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    next(err);
  }
});

router.patch("/:id/link", requireActor, (req, res) => {
  const evidenceId = req.params.id;
  const p = req.body ?? {};
  const caseId = String(p.case_id ?? "");
  if (!caseId) return res.status(422).json({ error: "validation_failed", message: "case_id required" });
  const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
  const c = db
    .prepare("SELECT id, status, responsible_engineer_id, contractor_user_id, entered_by, visibility FROM cases WHERE id = ?")
    .get(caseId) as CaseAccessSubject | undefined;
  if (!c) return res.status(404).json({ error: "not_found", message: "case not found" });
  if (!canEditCase(actorInfo, c)) return res.status(403).json({ error: "forbidden", message: "無權限修改此案件照片" });
  if (isClosedCaseStatus(c.status)) return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可修改照片" });
  const link = db
    .prepare("SELECT * FROM evidence_links WHERE evidence_id = ? AND target_type = 'case' AND target_id = ? AND removed_at IS NULL")
    .get(evidenceId, caseId) as { phase: string; evidence_id: string; is_representative: number; caption: string | null } | undefined;
  if (!link) return res.status(404).json({ error: "not_found", message: "evidence link not found" });
  const nextPhase = p.phase !== undefined && VALID_PHASES.has(p.phase) ? p.phase : link.phase;
  const nextRep = p.is_representative !== undefined ? (p.is_representative ? 1 : 0) : link.is_representative;
  const nextCaption = p.caption !== undefined ? (p.caption ? String(p.caption) : null) : link.caption;
  withTx(() => {
    db.prepare(
      "UPDATE evidence_links SET phase = ?, is_representative = ?, caption = ? WHERE evidence_id = ? AND target_type = 'case' AND target_id = ?",
    ).run(nextPhase, nextRep, nextCaption, evidenceId, caseId);
    if (nextPhase !== link.phase) audit(actorInfo.actor, "evidence", caseId, "evidence_phase_change", link.phase, nextPhase, evidenceId);
  });
  res.json({ data: { evidence_id: evidenceId, target_id: caseId, phase: nextPhase, is_representative: nextRep, caption: nextCaption } });
});

router.post("/:id/void", requireActor, (req, res) => {
  const evidenceId = req.params.id;
  const reason = String((req.body ?? {}).reason ?? "").trim();
  if (!reason) return res.status(422).json({ error: "validation_failed", message: "作廢需填理由" });
  const ev = db.prepare("SELECT id, voided FROM evidences WHERE id = ?").get(evidenceId) as { id: string; voided: number } | undefined;
  if (!ev) return res.status(404).json({ error: "not_found" });
  const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
  const linkedCase = db
    .prepare(
      `SELECT c.id, c.status, c.responsible_engineer_id, c.contractor_user_id, c.entered_by, c.visibility
       FROM evidence_links el JOIN cases c ON c.id = el.target_id
       WHERE el.evidence_id = ? AND el.target_type = 'case' AND el.removed_at IS NULL LIMIT 1`,
    )
    .get(evidenceId) as CaseAccessSubject | undefined;
  if (linkedCase) {
    if (!canEditCase(actorInfo, linkedCase)) return res.status(403).json({ error: "forbidden", message: "無權限作廢此案件照片" });
    if (isClosedCaseStatus(linkedCase.status)) return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可作廢照片" });
  } else if (!isManagerRole(actorInfo)) {
    return res.status(403).json({ error: "forbidden", message: "無權限作廢未關聯照片" });
  }
  const now = ts();
  withTx(() => {
    db.prepare("UPDATE evidences SET voided = 1, void_reason = ?, updated_at = ? WHERE id = ?").run(reason, now, evidenceId);
    audit(actorInfo.actor, "evidence", linkedCase?.id ?? evidenceId, "evidence_void", "active", "voided", reason);
  });
  res.json({ data: { id: evidenceId, voided: 1, void_reason: reason } });
});

router.post("/:id/unlink", requireActor, (req, res) => {
  const evidenceId = req.params.id;
  const p = req.body ?? {};
  const caseId = String(p.case_id ?? "");
  if (!caseId) return res.status(422).json({ error: "validation_failed", message: "case_id required" });
  const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
  const c = db
    .prepare("SELECT id, status, responsible_engineer_id, contractor_user_id, entered_by, visibility FROM cases WHERE id = ?")
    .get(caseId) as CaseAccessSubject | undefined;
  if (!c) return res.status(404).json({ error: "not_found", message: "case not found" });
  if (!canEditCase(actorInfo, c)) return res.status(403).json({ error: "forbidden", message: "無權限移除此案件照片" });
  if (isClosedCaseStatus(c.status)) return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可移除照片" });
  const link = db
    .prepare("SELECT * FROM evidence_links WHERE evidence_id = ? AND target_type = 'case' AND target_id = ? AND removed_at IS NULL")
    .get(evidenceId, caseId) as { phase: string; evidence_id: string; is_representative: number; caption: string | null } | undefined;
  if (!link) return res.status(404).json({ error: "not_found" });
  if (link.is_representative === 1) return res.status(409).json({ error: "representative_photo", message: "代表照片須先取消代表才能移除" });
  const now = ts();
  withTx(() => {
    db.prepare(
      "UPDATE evidence_links SET removed_at = ?, removed_by = ? WHERE evidence_id = ? AND target_type = 'case' AND target_id = ?",
    ).run(now, actorInfo.actor, evidenceId, caseId);
    audit(actorInfo.actor, "evidence", caseId, "evidence_unlink", link.phase, "removed", p.reason ?? evidenceId);
  });
  res.json({ data: { evidence_id: evidenceId, case_id: caseId, removed_at: now } });
});
