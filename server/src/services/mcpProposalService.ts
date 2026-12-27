import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ActorInfo } from "../auth.js";
import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { hashArgs, sanitizeErrorMessage } from "../lib/aiSafety.js";
import { AppError } from "../lib/appError.js";
import { validatePriorityValue, validateTaxonomyValue } from "../lib/taxonomy.js";
import { assertCanViewCase, isManagerRole, type CaseAccessSubject } from "./accessPolicy.js";
import { addCaseUpdate, assignCase, createCase } from "./caseWorkflowService.js";
import { isRoleAllowedMcp } from "./digestSchedulerService.js";
import { parseUtcTimestampMs } from "./mcpTokenService.js";

export const WRITE_PROPOSAL_TOOL_NAMES = new Set([
  "propose_case_draft",
  "propose_dispatch_plan",
  "propose_internal_note",
]);

export const WRITE_PROPOSAL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const PROPOSAL_TTL_MS = 7 * 86_400_000;
const DISPATCHABLE_STATUSES = new Set(["new", "pending_triage", "returned_triage", "processing"]);

export type ProposalType = "case_draft" | "dispatch_plan" | "internal_note";

interface ProposalRow {
  id: string;
  tenant_id: string;
  proposal_type: ProposalType;
  status: "pending" | "approved" | "rejected" | "expired";
  created_by_user_id: string;
  created_by_token_id: string | null;
  target_case_id: string | null;
  title: string;
  summary_text: string;
  payload_json: string;
  idempotency_key: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  applied_result_json: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
  created_by_name?: string | null;
  reviewed_by_name?: string | null;
  target_case_no?: string | null;
}

interface ProposalCreatedResult {
  proposal_id: string;
  status: "pending";
  review_url: string;
  expires_at: string;
}

function makeProposalId(): string {
  return `mcpp_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

function normalizeIdempotencyKey(raw: unknown): string {
  const key = typeof raw === "string" ? raw.trim() : "";
  if (key.length < 8 || key.length > 64) {
    throw new AppError(422, "validation_failed", "idempotency_key 須為 8–64 字元");
  }
  return key;
}

function withMcpIdempotency(
  actorId: string,
  toolName: string,
  rawKey: unknown,
  args: Record<string, unknown>,
  createFn: (idempotencyKey: string) => ProposalCreatedResult,
): ProposalCreatedResult {
  const key = normalizeIdempotencyKey(rawKey);
  const existing = db
    .prepare(
      `SELECT response_body, expires_at
       FROM idempotency_keys
       WHERE actor = ? AND method = 'MCP' AND path = ? AND key = ?`,
    )
    .get(actorId, toolName, key) as { response_body: string; expires_at: string } | undefined;

  if (existing && parseUtcTimestampMs(existing.expires_at) > Date.now()) {
    return JSON.parse(existing.response_body) as ProposalCreatedResult;
  }

  return withTx(() => {
    const result = createFn(key);
    const now = ts();
    db.prepare(
      `INSERT OR REPLACE INTO idempotency_keys
         (actor, method, path, key, request_hash, status_code, response_body, created_at, expires_at)
       VALUES (?, 'MCP', ?, ?, ?, 201, ?, ?, ?)`,
    ).run(actorId, toolName, key, hashArgs(args), JSON.stringify(result), now, result.expires_at);
    return result;
  });
}

export function proposeCaseDraft(
  actorInfo: ActorInfo,
  tokenId: string | null,
  args: Record<string, unknown>,
): ProposalCreatedResult {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
  }
  const description = typeof args.description === "string" ? args.description.trim() : "";
  if (!description || description.length > 2000) {
    throw new AppError(422, "validation_failed", "description 須為 1–2000 字元");
  }

  const tradeId = args.trade_id !== undefined && args.trade_id !== null && String(args.trade_id).trim() !== ""
    ? validateTaxonomyValue("trade", args.trade_id)
    : null;
  if (args.trade_id !== undefined && args.trade_id !== null && String(args.trade_id).trim() !== "" && !tradeId) {
    throw new AppError(422, "validation_failed", `無效的工種：${String(args.trade_id)}`);
  }

  const symptomId = args.symptom_id !== undefined && args.symptom_id !== null && String(args.symptom_id).trim() !== ""
    ? validateTaxonomyValue("symptom", args.symptom_id)
    : null;
  if (args.symptom_id !== undefined && args.symptom_id !== null && String(args.symptom_id).trim() !== "" && !symptomId) {
    throw new AppError(422, "validation_failed", `無效的現象：${String(args.symptom_id)}`);
  }

  const priority = args.priority !== undefined && args.priority !== null && String(args.priority).trim() !== ""
    ? validatePriorityValue(args.priority)
    : "general";
  if (!priority) {
    throw new AppError(422, "validation_failed", "priority 須為 urgent、general 或 low");
  }

  let locationId: string | null = null;
  if (typeof args.location_id === "string" && args.location_id.trim()) {
    const loc = db.prepare("SELECT id FROM locations WHERE id = ?").get(args.location_id.trim()) as { id: string } | undefined;
    if (!loc) throw new AppError(422, "validation_failed", "指定的 location_id 不存在");
    locationId = loc.id;
  }

  return withMcpIdempotency(actorInfo.actor, "propose_case_draft", args.idempotency_key, args, (key) => {
    const id = makeProposalId();
    const now = ts();
    const expiresAt = new Date(Date.now() + PROPOSAL_TTL_MS).toISOString();
    const payload = {
      description,
      location_id: locationId,
      location_detail: typeof args.location_detail === "string" ? args.location_detail.trim() || null : null,
      trade_id: tradeId,
      symptom_id: symptomId,
      priority,
      is_emergency: Boolean(args.is_emergency),
      due_date: typeof args.due_date === "string" && args.due_date.trim() ? args.due_date.trim().slice(0, 10) : null,
      asset_tag: typeof args.asset_tag === "string" ? args.asset_tag.trim() || null : null,
      rationale: typeof args.rationale === "string" ? args.rationale.trim() || null : null,
    };
    const title = `案件草稿：${description.slice(0, 40)}${description.length > 40 ? "..." : ""}`;
    db.prepare(
      `INSERT INTO mcp_action_proposals
         (id, tenant_id, proposal_type, status, created_by_user_id, created_by_token_id,
          target_case_id, title, summary_text, payload_json, idempotency_key, expires_at, created_at, updated_at)
       VALUES (?, 't_demo', 'case_draft', 'pending', ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, actorInfo.actor, tokenId, title, payload.rationale ?? description.slice(0, 120), JSON.stringify(payload), key, expiresAt, now, now);
    audit(actorInfo.actor, "mcp_action_proposal", id, "created", null, "case_draft", tokenId ? `token:${tokenId}` : "console");
    return { proposal_id: id, status: "pending", review_url: `/mcp/proposals/${id}`, expires_at: expiresAt };
  });
}

export function proposeDispatchPlan(
  actorInfo: ActorInfo,
  tokenId: string | null,
  args: Record<string, unknown>,
): ProposalCreatedResult {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
  }
  if (!isManagerRole(actorInfo)) {
    throw new AppError(403, "forbidden", "僅主管或管理員可建立派工建議提案");
  }

  const title = typeof args.title === "string" ? args.title.trim() : "";
  if (!title || title.length > 120) {
    throw new AppError(422, "validation_failed", "title 須為 1–120 字元");
  }
  if (!Array.isArray(args.items) || args.items.length < 1 || args.items.length > 30) {
    throw new AppError(422, "validation_failed", "items 須為 1–30 筆");
  }

  const validatedItems: Array<{
    case_id: string;
    case_no: string;
    contractor_party_id: string | null;
    responsible_engineer_id: string | null;
    due_date: string | null;
    rationale: string | null;
  }> = [];

  for (const rawItem of args.items) {
    if (!rawItem || typeof rawItem !== "object") {
      throw new AppError(422, "validation_failed", "items 項目格式錯誤");
    }
    const item = rawItem as Record<string, unknown>;
    const refId = typeof item.case_id === "string" ? item.case_id.trim() : "";
    if (!refId) throw new AppError(422, "validation_failed", "每個項目皆須提供 case_id");

    const c = db
      .prepare("SELECT id, case_no, status FROM cases WHERE id = ? OR case_no = ?")
      .get(refId, refId) as { id: string; case_no: string; status: string } | undefined;
    if (!c) throw new AppError(422, "validation_failed", `找不到案件：${refId}`);
    if (!DISPATCHABLE_STATUSES.has(c.status)) {
      throw new AppError(422, "validation_failed", `案件 ${c.case_no} 目前狀態（${c.status}）不可派工`);
    }

    let contractorPartyId: string | null = null;
    if (typeof item.contractor_party_id === "string" && item.contractor_party_id.trim()) {
      const pp = db
        .prepare("SELECT id FROM project_parties WHERE id = ?")
        .get(item.contractor_party_id.trim()) as { id: string } | undefined;
      if (!pp) throw new AppError(422, "validation_failed", `找不到承攬商：${item.contractor_party_id}`);
      contractorPartyId = pp.id;
    }

    let engId: string | null = null;
    if (typeof item.responsible_engineer_id === "string" && item.responsible_engineer_id.trim()) {
      const u = db
        .prepare("SELECT id FROM users WHERE id = ? AND status = 'active'")
        .get(item.responsible_engineer_id.trim()) as { id: string } | undefined;
      if (!u) throw new AppError(422, "validation_failed", `找不到啟用中之工程師：${item.responsible_engineer_id}`);
      engId = u.id;
    }

    validatedItems.push({
      case_id: c.id,
      case_no: c.case_no,
      contractor_party_id: contractorPartyId,
      responsible_engineer_id: engId,
      due_date: typeof item.due_date === "string" && item.due_date.trim() ? item.due_date.trim().slice(0, 10) : null,
      rationale: typeof item.rationale === "string" ? item.rationale.trim() || null : null,
    });
  }

  return withMcpIdempotency(actorInfo.actor, "propose_dispatch_plan", args.idempotency_key, args, (key) => {
    const id = makeProposalId();
    const now = ts();
    const expiresAt = new Date(Date.now() + PROPOSAL_TTL_MS).toISOString();
    const summaryText = `共 ${validatedItems.length} 筆案件派工建議`;
    db.prepare(
      `INSERT INTO mcp_action_proposals
         (id, tenant_id, proposal_type, status, created_by_user_id, created_by_token_id,
          target_case_id, title, summary_text, payload_json, idempotency_key, expires_at, created_at, updated_at)
       VALUES (?, 't_demo', 'dispatch_plan', 'pending', ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, actorInfo.actor, tokenId, title, summaryText, JSON.stringify({ items: validatedItems }), key, expiresAt, now, now);
    audit(actorInfo.actor, "mcp_action_proposal", id, "created", null, "dispatch_plan", tokenId ? `token:${tokenId}` : "console");
    return { proposal_id: id, status: "pending", review_url: `/mcp/proposals/${id}`, expires_at: expiresAt };
  });
}

export function proposeInternalNote(
  actorInfo: ActorInfo,
  tokenId: string | null,
  args: Record<string, unknown>,
): ProposalCreatedResult {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
  }
  const refId = typeof args.case_id === "string" ? args.case_id.trim() : "";
  if (!refId) throw new AppError(422, "validation_failed", "case_id 必填");

  const body = typeof args.body === "string" ? args.body.trim() : "";
  if (!body || body.length > 2000) {
    throw new AppError(422, "validation_failed", "body 須為 1–2000 字元");
  }

  const c = db
    .prepare(
      `SELECT id, case_no, status, visibility, responsible_engineer_id, contractor_user_id, entered_by
       FROM cases WHERE id = ? OR case_no = ?`,
    )
    .get(refId, refId) as (CaseAccessSubject & { case_no: string }) | undefined;
  if (!c) throw new AppError(404, "not_found", "找不到指定案件");
  assertCanViewCase(actorInfo, c);

  return withMcpIdempotency(actorInfo.actor, "propose_internal_note", args.idempotency_key, args, (key) => {
    const id = makeProposalId();
    const now = ts();
    const expiresAt = new Date(Date.now() + PROPOSAL_TTL_MS).toISOString();
    const title = `內部備註建議（${c.case_no}）`;
    db.prepare(
      `INSERT INTO mcp_action_proposals
         (id, tenant_id, proposal_type, status, created_by_user_id, created_by_token_id,
          target_case_id, title, summary_text, payload_json, idempotency_key, expires_at, created_at, updated_at)
       VALUES (?, 't_demo', 'internal_note', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, actorInfo.actor, tokenId, c.id, title, body.slice(0, 120), JSON.stringify({ case_id: c.id, case_no: c.case_no, body }), key, expiresAt, now, now);
    audit(actorInfo.actor, "mcp_action_proposal", id, "created", null, "internal_note", tokenId ? `token:${tokenId}` : "console");
    return { proposal_id: id, status: "pending", review_url: `/mcp/proposals/${id}`, expires_at: expiresAt };
  });
}

export function executeProposalTool(
  actorInfo: ActorInfo,
  tokenId: string | null,
  toolName: string,
  args: Record<string, unknown>,
): { payload: Record<string, unknown>; resultBytes: number; truncated: boolean } {
  let result: ProposalCreatedResult;
  if (toolName === "propose_case_draft") result = proposeCaseDraft(actorInfo, tokenId, args);
  else if (toolName === "propose_dispatch_plan") result = proposeDispatchPlan(actorInfo, tokenId, args);
  else if (toolName === "propose_internal_note") result = proposeInternalNote(actorInfo, tokenId, args);
  else throw new AppError(404, "unknown_tool", `未知的 MCP 工具：${toolName}`);

  const serialized = JSON.stringify(result);
  return { payload: result as unknown as Record<string, unknown>, resultBytes: Buffer.byteLength(serialized, "utf8"), truncated: false };
}

function assertCanAccessProposal(actorInfo: ActorInfo, row: ProposalRow): void {
  if (isManagerRole(actorInfo)) return;
  if (row.created_by_user_id === actorInfo.actor) return;
  throw new AppError(403, "forbidden", "無權限檢視或操作此提案");
}

function formatProposalRow(row: ProposalRow) {
  let payload: Record<string, unknown> = {};
  let appliedResult: Record<string, unknown> | null = null;
  try { payload = JSON.parse(row.payload_json) as Record<string, unknown>; } catch { /* ignore */ }
  if (row.applied_result_json) {
    try { appliedResult = JSON.parse(row.applied_result_json) as Record<string, unknown>; } catch { /* ignore */ }
  }
  const { payload_json: _p, applied_result_json: _a, ...rest } = row;
  return { ...rest, payload, applied_result: appliedResult };
}

export function listMcpProposals(
  actorInfo: ActorInfo,
  filters: { status?: string; proposal_type?: string; limit?: number; offset?: number } = {},
) {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
  }
  const conds: string[] = ["1 = 1"];
  const params: Array<string | number> = [];

  if (!isManagerRole(actorInfo)) {
    conds.push("p.created_by_user_id = ?");
    params.push(actorInfo.actor);
  }
  if (filters.status) {
    conds.push("p.status = ?");
    params.push(filters.status);
  }
  if (filters.proposal_type) {
    conds.push("p.proposal_type = ?");
    params.push(filters.proposal_type);
  }

  const where = conds.join(" AND ");
  const limit = Math.min(Math.max(Number(filters.limit ?? 25) || 25, 1), 100);
  const offset = Math.max(0, Number(filters.offset ?? 0) || 0);
  const total = (db.prepare(`SELECT COUNT(*) AS cnt FROM mcp_action_proposals p WHERE ${where}`).get(...params) as { cnt: number }).cnt;
  const rows = db
    .prepare(
      `SELECT p.*, u_c.display_name AS created_by_name, u_r.display_name AS reviewed_by_name, c.case_no AS target_case_no
       FROM mcp_action_proposals p
       LEFT JOIN users u_c ON u_c.id = p.created_by_user_id
       LEFT JOIN users u_r ON u_r.id = p.reviewed_by
       LEFT JOIN cases c ON c.id = p.target_case_id
       WHERE ${where}
       ORDER BY CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END, p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as unknown as ProposalRow[];

  return { data: rows.map(formatProposalRow), total, limit, offset };
}

export function getMcpProposalDetail(actorInfo: ActorInfo, id: string) {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
  }
  const row = db
    .prepare(
      `SELECT p.*, u_c.display_name AS created_by_name, u_r.display_name AS reviewed_by_name, c.case_no AS target_case_no
       FROM mcp_action_proposals p
       LEFT JOIN users u_c ON u_c.id = p.created_by_user_id
       LEFT JOIN users u_r ON u_r.id = p.reviewed_by
       LEFT JOIN cases c ON c.id = p.target_case_id
       WHERE p.id = ?`,
    )
    .get(id) as ProposalRow | undefined;
  if (!row) throw new AppError(404, "not_found", "找不到指定提案");
  assertCanAccessProposal(actorInfo, row);

  const formatted = formatProposalRow(row);
  if (row.proposal_type === "dispatch_plan" && Array.isArray(formatted.payload.items)) {
    const userMap = new Map(
      (db.prepare("SELECT id, display_name FROM users").all() as Array<{ id: string; display_name: string | null }>).map((u) => [u.id, u.display_name ?? u.id]),
    );
    const partyMap = new Map(
      (
        db
          .prepare("SELECT pp.id, o.name FROM project_parties pp LEFT JOIN organizations o ON o.id = pp.organization_id")
          .all() as Array<{ id: string; name: string | null }>
      ).map((p) => [p.id, p.name ?? p.id]),
    );
    formatted.payload = {
      ...formatted.payload,
      items: (formatted.payload.items as Array<Record<string, unknown>>).map((item) => ({
        ...item,
        contractor_name: typeof item.contractor_party_id === "string" ? partyMap.get(item.contractor_party_id) ?? null : null,
        responsible_engineer_name: typeof item.responsible_engineer_id === "string" ? userMap.get(item.responsible_engineer_id) ?? null : null,
      })),
    };
  }
  return formatted;
}

export function approveMcpProposal(
  actorInfo: ActorInfo,
  id: string,
  overrides: Record<string, unknown> = {},
) {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
  }
  const initial = db.prepare("SELECT * FROM mcp_action_proposals WHERE id = ?").get(id) as ProposalRow | undefined;
  if (!initial) throw new AppError(404, "not_found", "找不到指定提案");
  if (initial.proposal_type === "dispatch_plan" && !isManagerRole(actorInfo)) {
    throw new AppError(403, "forbidden", "僅主管或管理員可核准派工建議提案");
  }
  assertCanAccessProposal(actorInfo, initial);
  if (initial.status !== "pending") {
    throw new AppError(409, "proposal_already_processed", `此提案狀態為 ${initial.status}，無法重複核准`);
  }
  if (parseUtcTimestampMs(initial.expires_at) <= Date.now()) {
    db.prepare("UPDATE mcp_action_proposals SET status = 'expired', updated_at = ? WHERE id = ?").run(ts(), id);
    throw new AppError(409, "proposal_expired", "此提案已超過 7 天效期，無法套用");
  }

  const reviewNote = typeof overrides.review_note === "string" ? overrides.review_note.trim() || null : null;
  const reasonTag = `approved_mcp_proposal:${id} (token:${initial.created_by_token_id ?? "console"})`;

  return withTx(() => {
    const row = db.prepare("SELECT * FROM mcp_action_proposals WHERE id = ?").get(id) as unknown as ProposalRow;
    if (row.status !== "pending") {
      throw new AppError(409, "proposal_already_processed", `此提案狀態為 ${row.status}，無法重複核准`);
    }
    const payload = JSON.parse(row.payload_json) as Record<string, unknown>;
    let appliedResult: Record<string, unknown> = {};

    if (row.proposal_type === "case_draft") {
      const description = typeof overrides.description === "string" ? overrides.description.trim() : String(payload.description ?? "");
      if (!description) throw new AppError(422, "validation_failed", "description 必填");
      const created = createCase(
        {
          description,
          location_id: typeof overrides.location_id === "string" ? overrides.location_id : (payload.location_id as string | undefined) ?? undefined,
          location_detail: typeof overrides.location_detail === "string" ? overrides.location_detail : (payload.location_detail as string | null) ?? undefined,
          trade_id: typeof overrides.trade_id === "string" ? overrides.trade_id : (payload.trade_id as string | null) ?? undefined,
          symptom_id: typeof overrides.symptom_id === "string" ? overrides.symptom_id : (payload.symptom_id as string | null) ?? undefined,
          priority: typeof overrides.priority === "string" ? overrides.priority : (payload.priority as string | undefined) ?? "general",
          is_emergency: overrides.is_emergency !== undefined ? Boolean(overrides.is_emergency) : Boolean(payload.is_emergency),
          due_date: typeof overrides.due_date === "string" ? overrides.due_date : (payload.due_date as string | null) ?? undefined,
          asset_tag: typeof overrides.asset_tag === "string" ? overrides.asset_tag : (payload.asset_tag as string | null) ?? undefined,
        },
        actorInfo,
      );
      appliedResult = { case_id: created.id, case_no: created.case_no };
    } else if (row.proposal_type === "dispatch_plan") {
      const items = Array.isArray(payload.items) ? (payload.items as Array<Record<string, unknown>>) : [];
      const selectedSet = Array.isArray(overrides.selected_indices)
        ? new Set(overrides.selected_indices.filter((n): n is number => typeof n === "number" && Number.isInteger(n)))
        : null;
      const appliedIds: string[] = [];
      items.forEach((item, idx) => {
        if (selectedSet && !selectedSet.has(idx)) return;
        const cid = String(item.case_id);
        assignCase(
          cid,
          {
            contractor_party_id: (item.contractor_party_id as string | null) ?? undefined,
            responsible_engineer_id: (item.responsible_engineer_id as string | null) ?? undefined,
            due_date: (item.due_date as string | null) ?? undefined,
          },
          actorInfo.actor,
        );
        appliedIds.push(cid);
      });
      appliedResult = { assigned_case_ids: appliedIds, assigned_count: appliedIds.length };
    } else if (row.proposal_type === "internal_note") {
      if (!row.target_case_id) throw new AppError(422, "validation_failed", "提案缺少 target_case_id");
      const body = typeof overrides.body === "string" ? overrides.body.trim() : String(payload.body ?? "");
      if (!body || body.length > 2000) throw new AppError(422, "validation_failed", "body 須為 1–2000 字元");
      const upd = addCaseUpdate(row.target_case_id, { body, visibility: "internal" }, actorInfo);
      appliedResult = { update_id: upd.id, case_id: row.target_case_id };
    }

    const now = ts();
    db.prepare(
      `UPDATE mcp_action_proposals
       SET status = 'approved', reviewed_by = ?, reviewed_at = ?, review_note = ?,
           applied_result_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(actorInfo.actor, now, reviewNote, JSON.stringify(appliedResult), now, id);
    audit(actorInfo.actor, "mcp_action_proposal", id, "approved", "pending", "approved", reasonTag);
    return { id, status: "approved" as const, applied_result: appliedResult };
  });
}

export function rejectMcpProposal(actorInfo: ActorInfo, id: string, reviewNote?: string) {
  if (!isRoleAllowedMcp(actorInfo)) {
    throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
  }
  const row = db.prepare("SELECT * FROM mcp_action_proposals WHERE id = ?").get(id) as ProposalRow | undefined;
  if (!row) throw new AppError(404, "not_found", "找不到指定提案");
  if (row.proposal_type === "dispatch_plan" && !isManagerRole(actorInfo)) {
    throw new AppError(403, "forbidden", "僅主管或管理員可駁回派工建議提案");
  }
  assertCanAccessProposal(actorInfo, row);
  if (row.status !== "pending") {
    throw new AppError(409, "proposal_already_processed", `此提案狀態為 ${row.status}，無法駁回`);
  }
  const now = ts();
  const note = typeof reviewNote === "string" ? reviewNote.trim() || null : null;
  db.prepare(
    `UPDATE mcp_action_proposals
     SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ?
     WHERE id = ?`,
  ).run(actorInfo.actor, now, note, now, id);
  audit(actorInfo.actor, "mcp_action_proposal", id, "rejected", "pending", "rejected", note);
  return { id, status: "rejected" as const };
}

export function getMcpProposalCatalogItems(actorInfo?: ActorInfo, scopes?: Set<string>) {
  const canWrite = !scopes || scopes.has("write:drafts");
  if (!canWrite) return [];
  const isMgr = !actorInfo || isManagerRole(actorInfo);
  const all = [
    { name: "propose_case_draft", description: "建立待人工審核的案件草稿提案（不直接寫入 cases）", annotations: WRITE_PROPOSAL_ANNOTATIONS, inputSchema: { idempotency_key: "string (8-64)", description: "string", location_id: "string?", location_detail: "string?", trade_id: "string?", symptom_id: "string?", priority: "string?", is_emergency: "boolean?", due_date: "string?", asset_tag: "string?", rationale: "string?" } },
    { name: "propose_dispatch_plan", description: "主管限定：建立待人工核准的批次派工建議提案（1–30 筆）", annotations: WRITE_PROPOSAL_ANNOTATIONS, inputSchema: { idempotency_key: "string (8-64)", title: "string", items: "Array<{ case_id, contractor_party_id?, responsible_engineer_id?, due_date?, rationale? }>" }, managerOnly: true },
    { name: "propose_internal_note", description: "建立待人工審核的內部備註提案（套用時強制為 internal）", annotations: WRITE_PROPOSAL_ANNOTATIONS, inputSchema: { idempotency_key: "string (8-64)", case_id: "string", body: "string (1-2000)" } },
  ];
  return all.filter((t) => !t.managerOnly || isMgr).map(({ managerOnly: _m, ...rest }) => rest);
}

export function registerMcpProposalTools(
  server: McpServer,
  actorInfo: ActorInfo,
  scopes: Set<string>,
  tokenId: string | null,
  runTool: (name: string, args: Record<string, unknown>) => { payload: Record<string, unknown> },
): void {
  if (!scopes.has("write:drafts")) return;
  const register = (name: string, description: string, inputSchema: Record<string, z.ZodTypeAny>) => {
    server.registerTool(name, { description, inputSchema, annotations: { ...WRITE_PROPOSAL_ANNOTATIONS } }, async (rawArgs: Record<string, unknown>) => {
      try {
        const { payload } = runTool(name, rawArgs ?? {});
        return { content: [{ type: "text" as const, text: JSON.stringify(payload) }] };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: "text" as const, text: JSON.stringify({ error: err instanceof AppError ? err.code : "tool_error", message: sanitizeErrorMessage(err) }) }],
        };
      }
    });
  };

  register("propose_case_draft", "Stage a pending case draft proposal for human approval", {
    idempotency_key: z.string().min(8).max(64),
    description: z.string().min(1).max(2000),
    location_id: z.string().optional(),
    location_detail: z.string().optional(),
    trade_id: z.string().optional(),
    symptom_id: z.string().optional(),
    priority: z.enum(["urgent", "general", "low"]).optional(),
    is_emergency: z.boolean().optional(),
    due_date: z.string().optional(),
    asset_tag: z.string().optional(),
    rationale: z.string().optional(),
  });

  if (isManagerRole(actorInfo)) {
    register("propose_dispatch_plan", "Manager-only: stage a pending batch dispatch plan proposal for human approval", {
      idempotency_key: z.string().min(8).max(64),
      title: z.string().min(1).max(120),
      items: z
        .array(
          z.object({
            case_id: z.string(),
            contractor_party_id: z.string().optional(),
            responsible_engineer_id: z.string().optional(),
            due_date: z.string().optional(),
            rationale: z.string().optional(),
          }),
        )
        .min(1)
        .max(30),
    });
  }

  register("propose_internal_note", "Stage a pending internal note proposal for human approval (visibility forced to internal)", {
    idempotency_key: z.string().min(8).max(64),
    case_id: z.string(),
    body: z.string().min(1).max(2000),
  });
  void tokenId;
}
