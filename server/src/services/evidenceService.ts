import { createHash, randomBytes } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";
import { readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import type { ActorInfo } from "../auth.js";
import { UPLOAD_DIR } from "../config.js";
import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { isClosedCaseStatus } from "../lib/caseStatuses.js";
import { formatTaipeiDateTime, parseExifDateTimeOriginal, readImageDimensions } from "../lib/exif.js";
import { canAttachInitialReportAsset, canEditCase, type CaseAccessSubject } from "./accessPolicy.js";

export const MAX_IMAGE_EDGE = 1920;
export const VALID_PHASES = new Set(["before", "during", "after", "other"]);
export const MAX_EVIDENCES_PER_CASE = 20;

export interface BoardMetadata {
  projectName: string;
  location: string;
  reporter: string;
  capturedAt: string;
  capturedAtSource: "exif" | "upload";
  summary: string;
}

export interface UploadedTempFile {
  path: string;
  filename: string;
}

export function removeFileQuietly(filePath?: string): void {
  if (!filePath) return;
  try {
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {
    /* noop */
  }
}

export function detectImageMime(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf.length >= 6 && buf.subarray(0, 6).toString("ascii") === "GIF87a") {
    return { mime: "image/gif", ext: "gif" };
  }
  if (buf.length >= 6 && buf.subarray(0, 6).toString("ascii") === "GIF89a") {
    return { mime: "image/gif", ext: "gif" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export function assertMaxImageDimensions(buf: Buffer): void {
  const dims = readImageDimensions(buf);
  if (dims && (dims.width > MAX_IMAGE_EDGE || dims.height > MAX_IMAGE_EDGE)) {
    throw new AppError(
      422,
      "image_dimensions_exceeded",
      `圖片最長邊不可超過 ${MAX_IMAGE_EDGE}px（目前 ${dims.width}×${dims.height}）`,
    );
  }
}

export function resolveProjectName(tenantOrProjectId?: string | null): string {
  if (tenantOrProjectId && tenantOrProjectId.trim()) {
    const row = db
      .prepare("SELECT name FROM projects WHERE id = ? OR tenant_id = ? ORDER BY created_at LIMIT 1")
      .get(tenantOrProjectId, tenantOrProjectId) as { name?: string | null } | undefined;
    if (row?.name && row.name.trim()) return row.name.trim();
  }
  const fallback = db
    .prepare("SELECT name FROM projects ORDER BY created_at LIMIT 1")
    .get() as { name?: string | null } | undefined;
  return fallback?.name?.trim() || "工程專案";
}

export function resolveCaseDefaultLocation(caseId: string, locationDetail?: string | null): string {
  const loc = db
    .prepare(
      `SELECT l.drawing_code, l.name
       FROM case_locations cl
       JOIN locations l ON l.id = cl.location_id
       WHERE cl.case_id = ? AND cl.removed_at IS NULL
       ORDER BY cl.is_primary DESC
       LIMIT 1`,
    )
    .get(caseId) as { drawing_code?: string | null; name?: string | null } | undefined;
  const primary = [loc?.drawing_code, loc?.name].filter(Boolean).join(" ").trim();
  const detail = (locationDetail ?? "").trim();
  if (primary && detail) return `${primary} ${detail}`;
  return primary || detail || "";
}

export function parseBoardMetadataJson(raw: string | null | undefined): BoardMetadata | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    if (
      typeof parsed.projectName !== "string" ||
      typeof parsed.reporter !== "string" ||
      typeof parsed.capturedAt !== "string"
    ) {
      return null;
    }
    return {
      projectName: parsed.projectName,
      location: typeof parsed.location === "string" ? parsed.location : "",
      reporter: parsed.reporter,
      capturedAt: parsed.capturedAt,
      capturedAtSource: parsed.capturedAtSource === "exif" ? "exif" : "upload",
      summary: typeof parsed.summary === "string" ? parsed.summary : "",
    };
  } catch {
    return null;
  }
}

export function parseClientEditableBoardFields(
  body: Record<string, unknown>,
  fallbackLocation: string,
  fallbackSummary: string,
): { location: string; summary: string } {
  let metaObj: Record<string, unknown> | null = null;
  if (typeof body.board_metadata === "string" && body.board_metadata.trim()) {
    try {
      const parsed = JSON.parse(body.board_metadata) as unknown;
      if (parsed && typeof parsed === "object") metaObj = parsed as Record<string, unknown>;
    } catch {
      metaObj = null;
    }
  }
  const rawLocation = body.board_location ?? body.location ?? metaObj?.location ?? fallbackLocation;
  const rawSummary = body.board_summary ?? body.summary ?? metaObj?.summary ?? fallbackSummary;
  return {
    location: String(rawLocation ?? "").trim().slice(0, 200),
    summary: String(rawSummary ?? "").trim().slice(0, 500),
  };
}

export function extractSafeUploadFilename(storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  const filename = String(storagePath).split("/").pop() ?? "";
  if (!filename || filename.includes("\\") || filename === "." || filename === "..") return null;
  return filename;
}

export async function persistEvidenceUpload(params: {
  actorInfo: ActorInfo;
  body: Record<string, unknown>;
  origFile: UploadedTempFile;
  wmFile: UploadedTempFile;
  extraFiles: UploadedTempFile[];
}) {
  const { actorInfo, body, origFile, wmFile, extraFiles } = params;
  const renamedPaths: string[] = [];
  try {
    const caseId = String(body.case_id ?? "");
    if (!caseId) throw new AppError(400, "validation_failed", "case_id required");
    const rawPhase = String(body.phase ?? "");
    const phase = VALID_PHASES.has(rawPhase) ? rawPhase : "other";
    const isRepresentative = body.is_representative === "true" || body.is_representative === "1";
    const caption = body.caption ? String(body.caption) : null;
    const uploadedBy = actorInfo.actor;

    const c = db
      .prepare(
        "SELECT id, status, tenant_id, location_detail, responsible_engineer_id, contractor_user_id, entered_by, visibility FROM cases WHERE id = ?",
      )
      .get(caseId) as (CaseAccessSubject & { tenant_id: string; location_detail: string | null }) | undefined;
    if (!c) throw new AppError(404, "not_found", "case not found");
    if (!canAttachInitialReportAsset(actorInfo, c)) {
      throw new AppError(403, "forbidden", "無權限上傳照片至此案件");
    }
    if (isClosedCaseStatus(c.status)) {
      throw new AppError(409, "case_locked", "案件已結案、合併或作廢，不可上傳照片");
    }

    const isDual = origFile.path !== wmFile.path;
    const origContent = await readFile(origFile.path);
    const origDetected = detectImageMime(origContent);
    if (!origDetected) throw new AppError(415, "unsupported_media_type", "僅支援 JPEG、PNG、GIF、WebP 圖片檔案");
    assertMaxImageDimensions(origContent);

    const wmContent = isDual ? await readFile(wmFile.path) : origContent;
    const wmDetected = isDual ? detectImageMime(wmContent) : origDetected;
    if (!wmDetected) throw new AppError(415, "unsupported_media_type", "僅支援 JPEG、PNG、GIF、WebP 圖片檔案");
    if (isDual) assertMaxImageDimensions(wmContent);

    const activeCountRow = db
      .prepare(
        `SELECT COUNT(*) AS n
         FROM evidence_links el
         JOIN evidences e ON e.id = el.evidence_id
         WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL AND e.voided = 0`,
      )
      .get(caseId) as { n: number };
    if ((activeCountRow?.n ?? 0) >= MAX_EVIDENCES_PER_CASE) {
      throw new AppError(422, "evidence_limit_exceeded", `單一案件最多上傳 ${MAX_EVIDENCES_PER_CASE} 張有效照片`);
    }

    const baseId = `${Date.now()}_${randomBytes(4).toString("hex")}`;
    let originalPublicPath: string;
    let watermarkedPublicPath: string;
    if (isDual) {
      const origName = `${baseId}_orig.${origDetected.ext}`;
      const wmName = `${baseId}_wm.${wmDetected.ext}`;
      const origPath = join(UPLOAD_DIR, origName);
      const wmPath = join(UPLOAD_DIR, wmName);
      await rename(origFile.path, origPath);
      renamedPaths.push(origPath);
      await rename(wmFile.path, wmPath);
      renamedPaths.push(wmPath);
      originalPublicPath = `/uploads/${origName}`;
      watermarkedPublicPath = `/uploads/${wmName}`;
    } else {
      const finalName = `${baseId}.${origDetected.ext}`;
      const finalPath = join(UPLOAD_DIR, finalName);
      await rename(origFile.path, finalPath);
      renamedPaths.push(finalPath);
      originalPublicPath = `/uploads/${finalName}`;
      watermarkedPublicPath = `/uploads/${finalName}`;
    }

    for (const extra of extraFiles) {
      if (extra.path !== origFile.path && extra.path !== wmFile.path) removeFileQuietly(extra.path);
    }

    const exifDt = parseExifDateTimeOriginal(origContent);
    const capturedAt = exifDt ?? formatTaipeiDateTime();
    const capturedAtSource: "exif" | "upload" = exifDt ? "exif" : "upload";
    const defaultLocation = resolveCaseDefaultLocation(caseId, c.location_detail);
    const editable = parseClientEditableBoardFields(body, defaultLocation, caption ?? "");
    const boardMeta: BoardMetadata = {
      projectName: resolveProjectName(c.tenant_id),
      location: editable.location,
      reporter: uploadedBy,
      capturedAt,
      capturedAtSource,
      summary: editable.summary,
    };

    const fileHash = createHash("sha256").update(wmContent).digest("hex");
    const evidenceId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = ts();
    const finalCaption = caption ?? (editable.summary || null);

    withTx(() => {
      db.prepare(
        `INSERT INTO evidences (id, project_id, storage_path, original_file_path, watermarked_file_path, board_metadata_json, file_hash, taken_at, time_source, uploaded_at, uploaded_by, voided, void_reason, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      ).run(
        evidenceId,
        c.tenant_id,
        watermarkedPublicPath,
        originalPublicPath,
        watermarkedPublicPath,
        JSON.stringify(boardMeta),
        fileHash,
        capturedAt,
        capturedAtSource,
        now,
        uploadedBy,
        now,
        now,
      );
      db.prepare(
        "INSERT INTO evidence_links (evidence_id, target_type, target_id, phase, is_representative, caption, sort_order, removed_at, removed_by) VALUES (?,?,?,?,?,?,0,NULL,NULL)",
      ).run(evidenceId, "case", caseId, phase, isRepresentative ? 1 : 0, finalCaption);
      db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, caseId);
      audit(uploadedBy, "evidence", caseId, "evidence_upload", null, phase, finalCaption);
    });

    return {
      evidence_id: evidenceId,
      case_id: caseId,
      phase,
      is_representative: isRepresentative ? 1 : 0,
      caption: finalCaption,
      storage_path: watermarkedPublicPath,
      original_file_path: originalPublicPath,
      watermarked_file_path: watermarkedPublicPath,
      board_metadata: boardMeta,
      url: watermarkedPublicPath,
      file_hash: fileHash,
      mime_type: wmDetected.mime,
      taken_at: capturedAt,
      time_source: capturedAtSource,
      uploaded_at: now,
    };
  } catch (err) {
    for (const p of renamedPaths) removeFileQuietly(p);
    throw err;
  }
}

export async function updateEvidenceWhiteboard(params: {
  evidenceId: string;
  actorInfo: ActorInfo;
  body: Record<string, unknown>;
  file: UploadedTempFile;
}) {
  const { evidenceId, actorInfo, body, file } = params;
  let newWmPath = "";
  try {
    const ev = db
      .prepare("SELECT * FROM evidences WHERE id = ? AND voided = 0")
      .get(evidenceId) as
      | {
          id: string;
          storage_path: string;
          original_file_path: string | null;
          watermarked_file_path: string | null;
          board_metadata_json: string | null;
          uploaded_by: string | null;
          taken_at: string | null;
          time_source: string | null;
        }
      | undefined;
    if (!ev) throw new AppError(404, "not_found", "照片不存在或已作廢");

    const linkedCase = db
      .prepare(
        `SELECT c.id, c.tenant_id, c.location_detail, c.status, c.responsible_engineer_id, c.contractor_user_id, c.entered_by, c.visibility, el.caption
         FROM evidence_links el
         JOIN cases c ON c.id = el.target_id
         WHERE el.evidence_id = ? AND el.target_type = 'case' AND el.removed_at IS NULL
         LIMIT 1`,
      )
      .get(evidenceId) as
      | (CaseAccessSubject & { tenant_id: string; location_detail: string | null; caption: string | null })
      | undefined;
    if (!linkedCase) throw new AppError(404, "not_found", "找不到對應的案件關聯");
    if (!canEditCase(actorInfo, linkedCase)) {
      throw new AppError(403, "forbidden", "無權限重新編輯此案件照片小白板");
    }
    if (isClosedCaseStatus(linkedCase.status)) {
      throw new AppError(409, "case_locked", "案件已結案、合併或作廢，不可編輯電子小白板");
    }

    const origFilename = extractSafeUploadFilename(ev.original_file_path ?? ev.storage_path);
    if (!origFilename || !existsSync(join(UPLOAD_DIR, origFilename))) {
      throw new AppError(409, "original_missing", "找不到原始底圖，無法重新合成");
    }

    const wmContent = await readFile(file.path);
    const detected = detectImageMime(wmContent);
    if (!detected) throw new AppError(415, "unsupported_media_type", "僅支援 JPEG、PNG、GIF、WebP 圖片檔案");
    assertMaxImageDimensions(wmContent);

    const prevMeta: BoardMetadata = parseBoardMetadataJson(ev.board_metadata_json) ?? {
      projectName: resolveProjectName(linkedCase.tenant_id),
      location: resolveCaseDefaultLocation(linkedCase.id, linkedCase.location_detail),
      reporter: ev.uploaded_by ?? actorInfo.actor,
      capturedAt: ev.taken_at ?? formatTaipeiDateTime(),
      capturedAtSource: ev.time_source === "exif" ? "exif" : "upload",
      summary: linkedCase.caption ?? "",
    };

    const nextMeta: BoardMetadata = {
      projectName: prevMeta.projectName,
      reporter: prevMeta.reporter,
      capturedAt: prevMeta.capturedAt,
      capturedAtSource: prevMeta.capturedAtSource,
      location: body.location !== undefined ? String(body.location).trim().slice(0, 200) : prevMeta.location,
      summary: body.summary !== undefined ? String(body.summary).trim().slice(0, 500) : prevMeta.summary,
    };

    const wmFilename = `${Date.now()}_${randomBytes(4).toString("hex")}_wm.${detected.ext}`;
    newWmPath = join(UPLOAD_DIR, wmFilename);
    await rename(file.path, newWmPath);
    const newWmPublicPath = `/uploads/${wmFilename}`;
    const newHash = createHash("sha256").update(wmContent).digest("hex");
    const now = ts();

    withTx(() => {
      db.prepare(
        `UPDATE evidences
         SET storage_path = ?, watermarked_file_path = ?, file_hash = ?, board_metadata_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(newWmPublicPath, newWmPublicPath, newHash, JSON.stringify(nextMeta), now, evidenceId);
      if (body.summary !== undefined) {
        db.prepare(
          "UPDATE evidence_links SET caption = ? WHERE evidence_id = ? AND target_type = 'case' AND target_id = ?",
        ).run(nextMeta.summary || null, evidenceId, linkedCase.id);
      }
      db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, linkedCase.id);
      audit(
        actorInfo.actor,
        "evidence",
        linkedCase.id,
        "evidence_whiteboard_edit",
        JSON.stringify(prevMeta),
        JSON.stringify(nextMeta),
        evidenceId,
      );
    });

    const oldWm = ev.watermarked_file_path;
    const origPath = ev.original_file_path ?? ev.storage_path;
    if (oldWm && oldWm !== origPath && oldWm !== newWmPublicPath) {
      const oldFilename = extractSafeUploadFilename(oldWm);
      if (oldFilename) removeFileQuietly(join(UPLOAD_DIR, oldFilename));
    }

    return {
      evidence_id: evidenceId,
      case_id: linkedCase.id,
      original_file_path: origPath,
      watermarked_file_path: newWmPublicPath,
      file_hash: newHash,
      board_metadata: nextMeta,
      updated_at: now,
    };
  } catch (err) {
    if (newWmPath) removeFileQuietly(newWmPath);
    throw err;
  }
}
