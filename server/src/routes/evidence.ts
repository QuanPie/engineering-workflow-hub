import { Router } from "express";
import multer from "multer";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { db, withTx } from "../db.js";
import { actorFromRequest, requireActor } from "../auth.js";
import { canExternalAccessCase } from "../services/handoverService.js";
import { UPLOAD_DIR } from "../config.js";
import { audit, ts } from "../lib/activity.js";
import { isClosedCaseStatus } from "../lib/caseStatuses.js";
import { canAttachInitialReportAsset, canEditCase, isManagerRole, type CaseAccessSubject } from "../lib/caseAccess.js";

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

export const router = Router();

if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

router.get("/:id/file", (req, res) => {
  const viewer = actorFromRequest(req);
  if (!viewer) return res.status(401).json({ error: "unauthorized" });
  const row = db.prepare(
    `SELECT e.storage_path, c.id AS case_id, c.visibility, c.responsible_engineer_id
     FROM evidences e
     JOIN evidence_links el ON el.evidence_id = e.id AND el.target_type = 'case' AND el.removed_at IS NULL
     JOIN cases c ON c.id = el.target_id
     WHERE e.id = ? AND e.voided = 0
     LIMIT 1`,
  ).get(req.params.id) as { storage_path: string; mime_type: string | null; responsible_engineer_id: string | null; case_id: string; visibility: string | null } | undefined;
  if (!row) return res.status(404).json({ error: "not_found" });
  const allowed = viewer.role === "admin" || viewer.role === "pm" ||
    (!viewer.external && viewer.role === "engineer" && row.responsible_engineer_id === viewer.actor) ||
    (viewer.external && canExternalAccessCase(viewer.actor, row.case_id)) ||
    (viewer.role === "third_party" && row.visibility === "shared");
  if (!allowed) return res.status(404).json({ error: "not_found" });
  const filename = String(row.storage_path).split("/").pop() ?? "";
  if (!filename || filename.includes("\\") || filename === "." || filename === "..") return res.status(404).end();
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const safeMime = EXT_TO_MIME[ext];
  if (safeMime) {
    res.type(safeMime);
  } else {
    res.type("application/octet-stream");
    res.setHeader("Content-Disposition", "attachment");
  }
  createReadStream(`${UPLOAD_DIR}/${filename}`).on("error", () => res.status(404).end()).pipe(res);
});

const VALID_PHASES = new Set(["before", "during", "after", "other"]);
const MAX_EVIDENCES_PER_CASE = 20;

function removeFileQuietly(filePath?: string): void {
  if (!filePath) return;
  try {
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {
    /* noop */
  }
}

function detectImageMime(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf.length >= 6 && buf.subarray(0, 6).toString("ascii") === "GIF87a") {
    return { mime: "image/gif", ext: "gif" };
  }
  if (buf.length >= 6 && buf.subarray(0, 6).toString("ascii") === "GIF89a") {
    return { mime: "image/gif", ext: "gif" };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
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

// POST /api/evidence/upload — multipart field "file"; body: case_id, phase, caption?, is_representative?, taken_at?
router.post("/upload", requireActor, upload.single("file"), async (req, res, next) => {
  const f = (req as typeof req & { file?: { path: string; filename: string } }).file;
  try {
    const caseId = String(req.body?.case_id ?? "");
    const rawPhase = String(req.body?.phase ?? "");
    const phase = VALID_PHASES.has(rawPhase) ? rawPhase : "other";
    const isRepresentative = req.body?.is_representative === "true" || req.body?.is_representative === "1";
    const caption = req.body?.caption ? String(req.body.caption) : null;
    const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
    const uploadedBy = actorInfo.actor;

    if (!f) return res.status(400).json({ error: "no_file" });
    if (!caseId) {
      removeFileQuietly(f.path);
      return res.status(400).json({ error: "validation_failed", message: "case_id required" });
    }

    const c = db
      .prepare("SELECT id, status, tenant_id, responsible_engineer_id, entered_by, visibility FROM cases WHERE id = ?")
      .get(caseId) as (CaseAccessSubject & { tenant_id: string }) | undefined;
    if (!c) {
      removeFileQuietly(f.path);
      return res.status(404).json({ error: "not_found", message: "case not found" });
    }
    if (!canAttachInitialReportAsset(actorInfo, c)) {
      removeFileQuietly(f.path);
      return res.status(403).json({ error: "forbidden", message: "無權限上傳照片至此案件" });
    }
    if (isClosedCaseStatus(c.status)) {
      removeFileQuietly(f.path);
      return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可上傳照片" });
    }

    const content = await readFile(f.path);
    const detected = detectImageMime(content);
    if (!detected) {
      removeFileQuietly(f.path);
      return res.status(415).json({ error: "unsupported_media_type", message: "僅支援 JPEG、PNG、GIF、WebP 圖片檔案" });
    }

    const activeCountRow = db
      .prepare(
        `SELECT COUNT(*) AS n
         FROM evidence_links el
         JOIN evidences e ON e.id = el.evidence_id
         WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL AND e.voided = 0`,
      )
      .get(caseId) as { n: number };
    if ((activeCountRow?.n ?? 0) >= MAX_EVIDENCES_PER_CASE) {
      removeFileQuietly(f.path);
      return res.status(422).json({ error: "evidence_limit_exceeded", message: `單一案件最多上傳 ${MAX_EVIDENCES_PER_CASE} 張有效照片` });
    }

    const finalFilename = f.filename.replace(/\.tmp$/, `.${detected.ext}`);
    const finalPath = join(UPLOAD_DIR, finalFilename);
    await rename(f.path, finalPath);

    const fileHash = createHash("sha256").update(content).digest("hex");
    const evidenceId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = ts();
    const publicPath = `/uploads/${finalFilename}`;
    const takenAt = req.body?.taken_at ? String(req.body.taken_at) : null;
    const timeSource = takenAt ? String(req.body?.time_source ?? "exif") : "unknown";

    try {
      withTx(() => {
        db.prepare(
          `INSERT INTO evidences (id, project_id, storage_path, file_hash, taken_at, time_source, uploaded_at, uploaded_by, voided, void_reason, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
        ).run(
          evidenceId,
          c.tenant_id ?? "t_demo",
          publicPath,
          fileHash,
          takenAt,
          timeSource,
          now,
          uploadedBy,
          now,
          now,
        );

        db.prepare(
          "INSERT INTO evidence_links (evidence_id, target_type, target_id, phase, is_representative, caption, sort_order, removed_at, removed_by) VALUES (?,?,?,?,?,?,0,NULL,NULL)",
        ).run(evidenceId, "case", caseId, phase, isRepresentative ? 1 : 0, caption);

        db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, caseId);
        audit(uploadedBy, "evidence", caseId, "evidence_upload", null, phase, caption);
      });
    } catch (err) {
      removeFileQuietly(finalPath);
      throw err;
    }

    res.status(201).json({
      data: {
        evidence_id: evidenceId,
        case_id: caseId,
        phase,
        is_representative: isRepresentative ? 1 : 0,
        caption,
        storage_path: publicPath,
        url: publicPath,
        file_hash: fileHash,
        mime_type: detected.mime,
        taken_at: takenAt,
        time_source: timeSource,
        uploaded_at: now,
      },
    });
  } catch (err) {
    removeFileQuietly(f?.path);
    next(err);
  }
});

// PATCH /api/evidence/:id/link — update phase, is_representative, caption for a case link
router.patch("/:id/link", requireActor, (req, res) => {
  const evidenceId = req.params.id;
  const p = req.body ?? {};
  const caseId = String(p.case_id ?? "");
  if (!caseId) return res.status(422).json({ error: "validation_failed", message: "case_id required" });

  const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
  const c = db
    .prepare("SELECT id, status, responsible_engineer_id, entered_by, visibility FROM cases WHERE id = ?")
    .get(caseId) as CaseAccessSubject | undefined;
  if (!c) return res.status(404).json({ error: "not_found", message: "case not found" });
  if (!canEditCase(actorInfo, c)) {
    return res.status(403).json({ error: "forbidden", message: "無權限修改此案件照片" });
  }
  if (isClosedCaseStatus(c.status)) {
    return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可修改照片" });
  }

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

    if (nextPhase !== link.phase) {
      audit(actorInfo.actor, "evidence", caseId, "evidence_phase_change", link.phase, nextPhase, evidenceId);
    }
  });

  res.json({
    data: { evidence_id: evidenceId, target_id: caseId, phase: nextPhase, is_representative: nextRep, caption: nextCaption },
  });
});

// POST /api/evidence/:id/void — soft void evidence (never hard-delete)
router.post("/:id/void", requireActor, (req, res) => {
  const evidenceId = req.params.id;
  const p = req.body ?? {};
  const reason = String(p.reason ?? "").trim();
  if (!reason) return res.status(422).json({ error: "validation_failed", message: "作廢需填理由" });

  const ev = db.prepare("SELECT * FROM evidences WHERE id = ?").get(evidenceId) as { id: string; voided: number } | undefined;
  if (!ev) return res.status(404).json({ error: "not_found" });

  const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
  const linkedCase = db
    .prepare(
      `SELECT c.id, c.status, c.responsible_engineer_id, c.entered_by, c.visibility
       FROM evidence_links el
       JOIN cases c ON c.id = el.target_id
       WHERE el.evidence_id = ? AND el.target_type = 'case' AND el.removed_at IS NULL
       LIMIT 1`,
    )
    .get(evidenceId) as CaseAccessSubject | undefined;

  if (linkedCase) {
    if (!canEditCase(actorInfo, linkedCase)) {
      return res.status(403).json({ error: "forbidden", message: "無權限作廢此案件照片" });
    }
    if (isClosedCaseStatus(linkedCase.status)) {
      return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可作廢照片" });
    }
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

// POST /api/evidence/:id/unlink — soft remove link from case (Spec v0.4: representative must be unmarked first)
router.post("/:id/unlink", requireActor, (req, res) => {
  const evidenceId = req.params.id;
  const p = req.body ?? {};
  const caseId = String(p.case_id ?? "");
  if (!caseId) return res.status(422).json({ error: "validation_failed", message: "case_id required" });

  const actorInfo = req.actorInfo ?? actorFromRequest(req)!;
  const c = db
    .prepare("SELECT id, status, responsible_engineer_id, entered_by, visibility FROM cases WHERE id = ?")
    .get(caseId) as CaseAccessSubject | undefined;
  if (!c) return res.status(404).json({ error: "not_found", message: "case not found" });
  if (!canEditCase(actorInfo, c)) {
    return res.status(403).json({ error: "forbidden", message: "無權限移除此案件照片" });
  }
  if (isClosedCaseStatus(c.status)) {
    return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可移除照片" });
  }

  const link = db
    .prepare("SELECT * FROM evidence_links WHERE evidence_id = ? AND target_type = 'case' AND target_id = ? AND removed_at IS NULL")
    .get(evidenceId, caseId) as { phase: string; evidence_id: string; is_representative: number; caption: string | null } | undefined;
  if (!link) return res.status(404).json({ error: "not_found" });
  if (link.is_representative === 1) {
    return res.status(409).json({ error: "representative_photo", message: "代表照片須先取消代表才能移除" });
  }

  const now = ts();
  withTx(() => {
    db.prepare(
      "UPDATE evidence_links SET removed_at = ?, removed_by = ? WHERE evidence_id = ? AND target_type = 'case' AND target_id = ?",
    ).run(now, actorInfo.actor, evidenceId, caseId);
    audit(actorInfo.actor, "evidence", caseId, "evidence_unlink", link.phase, "removed", p.reason ?? evidenceId);
  });

  res.json({ data: { evidence_id: evidenceId, case_id: caseId, removed_at: now } });
});
