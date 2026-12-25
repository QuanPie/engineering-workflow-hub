import type { ActorInfo, Role } from "../auth.js";
import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import {
  assertCanViewCase,
  canViewCase,
  canViewInternalNotes,
  type CaseAccessSubject,
} from "./accessPolicy.js";

export type CommentVisibility = "public" | "internal";

export interface CaseCommentItem {
  id: string;
  case_id: string;
  author_id: string;
  author_display_name: string;
  author_role: string | null;
  visibility: CommentVisibility;
  body: string;
  mentioned_user_ids: string[];
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
}

export interface MentionCandidate {
  id: string;
  login_id: string;
  display_name: string;
  org: string | null;
  role: string;
}

interface RawCommentRow {
  id: string;
  case_id: string;
  author_id: string;
  author_display_name: string | null;
  author_role: string | null;
  visibility: string;
  body: string;
  mentions_json: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
}

interface ActiveUserRow {
  id: string;
  login_id: string;
  display_name: string | null;
  org: string | null;
  role: Role;
  ui_profile: string;
}

function getCaseSubjectOrThrow(caseId: string): CaseAccessSubject {
  const row = db
    .prepare(
      "SELECT id, status, visibility, responsible_engineer_id, contractor_user_id, entered_by FROM cases WHERE id = ?",
    )
    .get(caseId) as CaseAccessSubject | undefined;
  if (!row) throw new AppError(404, "not_found", "案件不存在");
  return row;
}

export function actorInfoFromUserRow(
  u: Pick<ActiveUserRow, "id" | "role" | "ui_profile" | "display_name">,
): ActorInfo {
  const external = u.role === "third_party" && u.ui_profile === "engineer";
  return {
    actor: u.id,
    role: external ? "engineer" : u.role,
    external,
    display_name: u.display_name ?? null,
  };
}

function parseMentionsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0))];
  } catch {
    return [];
  }
}

function normalizeCommentBody(raw: unknown): string {
  const body = typeof raw === "string" ? raw.trim() : "";
  if (body.length < 1 || body.length > 4000) {
    throw new AppError(422, "validation_failed", "留言內容須為 1 至 4000 字元");
  }
  return body;
}

function normalizeMentionIds(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new AppError(422, "validation_failed", "mentioned_user_ids 須為陣列");
  }
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !item.trim()) {
      throw new AppError(422, "validation_failed", "mentioned_user_ids 包含無效項目");
    }
    ids.push(item.trim());
  }
  return [...new Set(ids)];
}

function toCommentItem(row: RawCommentRow): CaseCommentItem {
  return {
    id: row.id,
    case_id: row.case_id,
    author_id: row.author_id,
    author_display_name: row.author_display_name ?? row.author_id,
    author_role: row.author_role ?? null,
    visibility: row.visibility === "internal" ? "internal" : "public",
    body: row.body,
    mentioned_user_ids: parseMentionsJson(row.mentions_json),
    created_at: row.created_at,
    edited_at: row.edited_at ?? null,
    deleted_at: row.deleted_at ?? null,
  };
}

function getAuthorizedCandidatesForCase(
  caseRow: CaseAccessSubject,
  effectiveVis: CommentVisibility,
): MentionCandidate[] {
  const users = db
    .prepare(
      `SELECT id, login_id, display_name, org, role, ui_profile
       FROM users
       WHERE status = 'active'
       ORDER BY display_name, login_id`,
    )
    .all() as unknown as ActiveUserRow[];

  const result: MentionCandidate[] = [];
  for (const u of users) {
    const cand = actorInfoFromUserRow(u);
    const isInternal = canViewInternalNotes(cand);
    const allowed =
      effectiveVis === "internal"
        ? isInternal
        : isInternal || canViewCase(cand, caseRow);
    if (!allowed) continue;
    result.push({
      id: u.id,
      login_id: u.login_id,
      display_name: u.display_name ?? u.login_id,
      org: u.org ?? null,
      role: u.role,
    });
  }
  return result;
}

function assertValidMentions(
  caseRow: CaseAccessSubject,
  effectiveVis: CommentVisibility,
  mentionIds: string[],
): string[] {
  if (mentionIds.length === 0) return [];
  const allowedIds = new Set(getAuthorizedCandidatesForCase(caseRow, effectiveVis).map((u) => u.id));
  for (const uid of mentionIds) {
    if (!allowedIds.has(uid)) {
      throw new AppError(422, "invalid_mentions", "包含無權限檢視此案件或內部註記的標註對象");
    }
  }
  return mentionIds;
}

function getCommentRowById(caseId: string, commentId: string): RawCommentRow | undefined {
  return db
    .prepare(
      `SELECT cc.id, cc.case_id, cc.author_id, u.display_name AS author_display_name, u.role AS author_role,
              cc.visibility, cc.body, cc.mentions_json, cc.created_at, cc.edited_at, cc.deleted_at
       FROM case_comments cc
       LEFT JOIN users u ON u.id = cc.author_id
       WHERE cc.id = ? AND cc.case_id = ? AND cc.deleted_at IS NULL`,
    )
    .get(commentId, caseId) as RawCommentRow | undefined;
}

function insertMentionNotifications(caseId: string, userIds: string[], now: string): void {
  if (userIds.length === 0) return;
  const stmt = db.prepare(
    `INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at)
     VALUES (?, ?, 'case_mention', ?, 'inapp', ?, NULL, ?, ?)`,
  );
  for (const uid of userIds) {
    const id = `nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    stmt.run(id, uid, caseId, now, now, now);
  }
}

export function listCaseComments(caseId: string, viewer: ActorInfo | null): CaseCommentItem[] {
  const c = getCaseSubjectOrThrow(caseId);
  assertCanViewCase(viewer, c);

  const canSeeInternal = canViewInternalNotes(viewer);
  const sql = `
    SELECT cc.id, cc.case_id, cc.author_id, u.display_name AS author_display_name, u.role AS author_role,
           cc.visibility, cc.body, cc.mentions_json, cc.created_at, cc.edited_at, cc.deleted_at
    FROM case_comments cc
    LEFT JOIN users u ON u.id = cc.author_id
    WHERE cc.case_id = ? AND cc.deleted_at IS NULL${canSeeInternal ? "" : " AND cc.visibility = 'public'"}
    ORDER BY cc.created_at ASC, cc.id ASC
  `;
  const rows = db.prepare(sql).all(caseId) as unknown as RawCommentRow[];
  return rows.map(toCommentItem);
}

export function listMentionCandidates(
  caseId: string,
  rawVisibility: string | undefined,
  viewer: ActorInfo | null,
): MentionCandidate[] {
  const c = getCaseSubjectOrThrow(caseId);
  assertCanViewCase(viewer, c);

  const effectiveVis: CommentVisibility = !canViewInternalNotes(viewer)
    ? "public"
    : rawVisibility === "internal"
      ? "internal"
      : "public";

  return getAuthorizedCandidatesForCase(c, effectiveVis);
}

export function createCaseComment(
  caseId: string,
  input: { body?: unknown; visibility?: unknown; mentioned_user_ids?: unknown },
  actorInfo: ActorInfo,
): CaseCommentItem {
  const c = getCaseSubjectOrThrow(caseId);
  assertCanViewCase(actorInfo, c);

  const body = normalizeCommentBody(input.body);
  const effectiveVis: CommentVisibility = !canViewInternalNotes(actorInfo)
    ? "public"
    : input.visibility === "internal"
      ? "internal"
      : "public";

  const requestedMentions = normalizeMentionIds(input.mentioned_user_ids);
  const mentions = assertValidMentions(c, effectiveVis, requestedMentions);
  const notifyUserIds = mentions.filter((uid) => uid !== actorInfo.actor);

  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();

  withTx(() => {
    db.prepare(
      `INSERT INTO case_comments (id, case_id, author_id, visibility, body, mentions_json, created_at, edited_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
    ).run(commentId, caseId, actorInfo.actor, effectiveVis, body, JSON.stringify(mentions), now);
    insertMentionNotifications(caseId, notifyUserIds, now);
    db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, caseId);
    audit(actorInfo.actor, "case_comment", caseId, "comment_create", null, effectiveVis, commentId);
  });

  const created = getCommentRowById(caseId, commentId);
  if (!created) throw new AppError(500, "internal_error", "建立留言失敗");
  return toCommentItem(created);
}

export function updateCaseComment(
  caseId: string,
  commentId: string,
  input: { body?: unknown; mentioned_user_ids?: unknown },
  actorInfo: ActorInfo,
): CaseCommentItem {
  const c = getCaseSubjectOrThrow(caseId);
  assertCanViewCase(actorInfo, c);

  const existing = getCommentRowById(caseId, commentId);
  if (!existing) throw new AppError(404, "not_found", "留言不存在或已刪除");
  if (!canViewInternalNotes(actorInfo) && existing.visibility === "internal") {
    throw new AppError(404, "not_found", "留言不存在或已刪除");
  }
  if (existing.author_id !== actorInfo.actor) {
    throw new AppError(403, "forbidden", "僅作者本人可編輯留言");
  }

  const body = normalizeCommentBody(input.body);
  const effectiveVis: CommentVisibility = existing.visibility === "internal" ? "internal" : "public";
  const prevMentions = parseMentionsJson(existing.mentions_json);
  const prevSet = new Set(prevMentions);
  const nextMentions =
    input.mentioned_user_ids === undefined
      ? prevMentions
      : assertValidMentions(c, effectiveVis, normalizeMentionIds(input.mentioned_user_ids));
  const addedMentions = nextMentions.filter((uid) => !prevSet.has(uid) && uid !== actorInfo.actor);
  const now = ts();

  withTx(() => {
    db.prepare(
      `UPDATE case_comments SET body = ?, mentions_json = ?, edited_at = ? WHERE id = ? AND case_id = ?`,
    ).run(body, JSON.stringify(nextMentions), now, commentId, caseId);
    insertMentionNotifications(caseId, addedMentions, now);
    audit(actorInfo.actor, "case_comment", caseId, "comment_edit", effectiveVis, effectiveVis, commentId);
  });

  const updated = getCommentRowById(caseId, commentId);
  if (!updated) throw new AppError(404, "not_found", "留言不存在或已刪除");
  return toCommentItem(updated);
}

export function deleteCaseComment(
  caseId: string,
  commentId: string,
  actorInfo: ActorInfo,
): { ok: true; id: string; deleted_at: string } {
  const c = getCaseSubjectOrThrow(caseId);
  assertCanViewCase(actorInfo, c);

  const existing = getCommentRowById(caseId, commentId);
  if (!existing) throw new AppError(404, "not_found", "留言不存在或已刪除");
  if (!canViewInternalNotes(actorInfo) && existing.visibility === "internal") {
    throw new AppError(404, "not_found", "留言不存在或已刪除");
  }
  if (existing.author_id !== actorInfo.actor) {
    throw new AppError(403, "forbidden", "僅作者本人可刪除留言");
  }

  const now = ts();
  withTx(() => {
    db.prepare(
      `UPDATE case_comments SET deleted_at = ? WHERE id = ? AND case_id = ?`,
    ).run(now, commentId, caseId);
    audit(actorInfo.actor, "case_comment", caseId, "comment_delete", existing.visibility, null, commentId);
  });

  return { ok: true, id: commentId, deleted_at: now };
}
