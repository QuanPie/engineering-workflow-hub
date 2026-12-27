import { randomUUID } from "node:crypto";
import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { getActiveTaxonomy, validateTaxonomyValue } from "../lib/taxonomy.js";
import { estimateTokens } from "../lib/tokenEstimate.js";
import { BUILTIN_AI_SKILLS_BY_KEY, type AiSkillScope } from "./builtinAiSkills.js";

export type { AiSkillScope } from "./builtinAiSkills.js";

export const VALID_AI_SKILL_SCOPES: readonly AiSkillScope[] = ["all", "photo_prefill", "case_field_assist", "mcp"];
export const SKILL_MAX_TOKENS = 2250;
export const SKILL_MAX_CHARS = 12000;
export const SCOPE_BUDGETS: Record<AiSkillScope, number> = {
  all: 3000,
  photo_prefill: 3000,
  case_field_assist: 3000,
  mcp: 6000,
};
export const SCOPE_TOKEN_BUDGETS: Record<AiSkillScope, number> = {
  all: 3000,
  photo_prefill: 3000,
  case_field_assist: 3000,
  mcp: 6000,
};

export interface AiSkillRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string;
  scope: AiSkillScope;
  trade_id: string | null;
  content: string;
  enabled: number;
  priority: number;
  is_builtin: number;
  builtin_key: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface AiSkillListItem extends Omit<AiSkillRow, "enabled" | "is_builtin"> {
  enabled: boolean;
  is_builtin: boolean;
  included_in_budget: boolean;
  estimated_tokens: number;
}

export interface ScopeBudgetSummary {
  usedChars: number;
  budgetChars: number;
  usedTokens: number;
  budgetTokens: number;
  overflowCount: number;
}

export interface ResolvedSkillsResult {
  text: string;
  appliedSkillIds: string[];
  excludedSkillIds: string[];
  truncated: boolean;
  usedChars: number;
  budgetChars: number;
  usedTokens: number;
  budgetTokens: number;
}

export interface CreateAiSkillInput {
  name?: string;
  description?: string;
  scope?: string;
  trade_id?: string | null;
  content?: string;
  enabled?: boolean;
  priority?: number;
}

export interface UpdateAiSkillInput {
  name?: string;
  description?: string;
  scope?: string;
  trade_id?: string | null;
  content?: string;
  enabled?: boolean;
  priority?: number;
}

function formatSkillSection(name: string, content: string): string {
  return `### ${name.trim()}\n${content.trim()}`;
}

function toListItem(row: AiSkillRow, includedInBudget: boolean): AiSkillListItem {
  return {
    ...row,
    enabled: Boolean(row.enabled),
    is_builtin: Boolean(row.is_builtin),
    included_in_budget: includedInBudget,
    estimated_tokens: estimateTokens(row.content),
  };
}

function assertValidScope(scope: string): AiSkillScope {
  const s = scope.trim() as AiSkillScope;
  if (!VALID_AI_SKILL_SCOPES.includes(s)) {
    throw new AppError(422, "validation_failed", "無效的技能適用情境（scope）");
  }
  return s;
}

function validateOptionalTradeId(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const valid = validateTaxonomyValue("trade", trimmed);
  if (!valid) {
    throw new AppError(422, "validation_failed", `無效的工種篩選值：${trimmed}`);
  }
  return valid;
}

function validatePriority(raw: unknown, fallback = 100): number {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 999) {
    throw new AppError(422, "validation_failed", "優先權（priority）須為 0–999 之整數");
  }
  return n;
}

export function resolveSiteSkills(scope: AiSkillScope, tradeId?: string | null): ResolvedSkillsResult {
  const budgetChars = SCOPE_BUDGETS[scope];
  const budgetTokens = SCOPE_TOKEN_BUDGETS[scope];
  const trimmedTrade = tradeId?.trim() || null;

  const rows = (
    trimmedTrade
      ? db
          .prepare(
            `SELECT id, tenant_id, name, description, scope, trade_id, content, enabled, priority,
                    is_builtin, builtin_key, updated_by, created_at, updated_at, archived_at
             FROM ai_skills
             WHERE archived_at IS NULL AND enabled = 1
               AND (scope = 'all' OR scope = ?)
               AND (trade_id IS NULL OR trade_id = ?)
             ORDER BY priority DESC, updated_at DESC, id ASC`,
          )
          .all(scope, trimmedTrade)
      : db
          .prepare(
            `SELECT id, tenant_id, name, description, scope, trade_id, content, enabled, priority,
                    is_builtin, builtin_key, updated_by, created_at, updated_at, archived_at
             FROM ai_skills
             WHERE archived_at IS NULL AND enabled = 1
               AND (scope = 'all' OR scope = ?)
               AND trade_id IS NULL
             ORDER BY priority DESC, updated_at DESC, id ASC`,
          )
          .all(scope)
  ) as unknown as AiSkillRow[];

  const sections: string[] = [];
  const appliedSkillIds: string[] = [];
  const excludedSkillIds: string[] = [];
  let usedChars = 0;
  let usedTokens = 0;
  let truncated = false;

  for (const row of rows) {
    const section = formatSkillSection(row.name, row.content);
    const sep = sections.length > 0 ? 2 : 0;
    const sectionTokens = estimateTokens(section);
    const sepTokens = sections.length > 0 ? 1 : 0;
    if (usedTokens + sepTokens + sectionTokens > budgetTokens) {
      truncated = true;
      excludedSkillIds.push(row.id);
      continue;
    }
    sections.push(section);
    appliedSkillIds.push(row.id);
    usedChars += sep + section.length;
    usedTokens += sepTokens + sectionTokens;
  }

  return {
    text: sections.join("\n\n"),
    appliedSkillIds,
    excludedSkillIds,
    truncated,
    usedChars,
    budgetChars,
    usedTokens,
    budgetTokens,
  };
}

function computeScopeBudgets(): {
  budgets: Record<AiSkillScope, ScopeBudgetSummary>;
  includedByScope: Record<AiSkillScope, Set<string>>;
} {
  const budgets = {} as Record<AiSkillScope, ScopeBudgetSummary>;
  const includedByScope = {} as Record<AiSkillScope, Set<string>>;

  for (const scope of VALID_AI_SKILL_SCOPES) {
    const res = resolveSiteSkills(scope, null);
    budgets[scope] = {
      usedChars: res.usedChars,
      budgetChars: res.budgetChars,
      usedTokens: res.usedTokens,
      budgetTokens: res.budgetTokens,
      overflowCount: res.excludedSkillIds.length,
    };
    includedByScope[scope] = new Set(res.appliedSkillIds);
  }

  return { budgets, includedByScope };
}

export function listSkillsWithBudget(filters: { scope?: string; trade_id?: string; enabled?: string; archived?: string } = {}) {
  const { budgets, includedByScope } = computeScopeBudgets();

  const archivedOnly =
    filters.archived === "only" || filters.archived === "true" || filters.archived === "1";
  const conds: string[] = [archivedOnly ? "archived_at IS NOT NULL" : "archived_at IS NULL"];
  const params: Array<string | number> = [];

  if (filters.scope && VALID_AI_SKILL_SCOPES.includes(filters.scope as AiSkillScope)) {
    conds.push("scope = ?");
    params.push(filters.scope);
  }
  if (filters.trade_id !== undefined && filters.trade_id !== "") {
    if (filters.trade_id === "__none__") {
      conds.push("trade_id IS NULL");
    } else {
      conds.push("trade_id = ?");
      params.push(filters.trade_id);
    }
  }
  if (!archivedOnly) {
    if (filters.enabled === "true" || filters.enabled === "1") {
      conds.push("enabled = 1");
    } else if (filters.enabled === "false" || filters.enabled === "0") {
      conds.push("enabled = 0");
    }
  }

  const rows = db
    .prepare(
      `SELECT id, tenant_id, name, description, scope, trade_id, content, enabled, priority,
              is_builtin, builtin_key, updated_by, created_at, updated_at, archived_at
       FROM ai_skills
       WHERE ${conds.join(" AND ")}
       ORDER BY ${archivedOnly ? "archived_at DESC, " : ""}priority DESC, updated_at DESC, id ASC`,
    )
    .all(...params) as unknown as AiSkillRow[];

  const skills = rows.map((row) => {
    const included = archivedOnly
      ? false
      : row.enabled === 1 && row.trade_id === null
        ? includedByScope[row.scope].has(row.id)
        : true;
    return toListItem(row, included);
  });

  return {
    skills,
    budgets,
    trades: getActiveTaxonomy().trades,
  };
}

export function listSkillsForMcp(args: {
  scope?: string;
  trade_id?: string | null;
  skill_ids?: string[];
  include_content?: boolean;
  limit?: number;
  offset?: number;
}) {
  const scope: AiSkillScope =
    args.scope && VALID_AI_SKILL_SCOPES.includes(args.scope as AiSkillScope)
      ? (args.scope as AiSkillScope)
      : "mcp";
  const tradeId = args.trade_id?.trim() || null;
  const skillIds = Array.isArray(args.skill_ids)
    ? [...new Set(args.skill_ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim()))]
    : [];
  const loadContent = skillIds.length > 0 || Boolean(args.include_content);
  const limit = Math.min(Math.max(Number(args.limit ?? 20) || 20, 1), 50);
  const offset = Math.max(0, Number(args.offset ?? 0) || 0);

  const conds: string[] = ["archived_at IS NULL", "enabled = 1"];
  const params: Array<string | number> = [];

  if (skillIds.length > 0) {
    conds.push(`id IN (${skillIds.map(() => "?").join(", ")})`);
    params.push(...skillIds);
  } else {
    conds.push("(scope = 'all' OR scope = ?)");
    params.push(scope);
    if (tradeId) {
      conds.push("(trade_id IS NULL OR trade_id = ?)");
      params.push(tradeId);
    }
  }

  const where = `WHERE ${conds.join(" AND ")}`;
  const total = (db.prepare(`SELECT COUNT(*) AS cnt FROM ai_skills ${where}`).get(...params) as { cnt: number }).cnt;

  if (!loadContent) {
    const rows = db
      .prepare(
        `SELECT id, name, description, scope, trade_id, priority, is_builtin
         FROM ai_skills ${where}
         ORDER BY priority DESC, updated_at DESC, id ASC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as Array<{
      id: string;
      name: string;
      description: string;
      scope: AiSkillScope;
      trade_id: string | null;
      priority: number;
      is_builtin: number;
    }>;

    return {
      mode: "index" as const,
      scope,
      total,
      limit,
      offset,
      skills: rows.map((r) => ({ ...r, is_builtin: Boolean(r.is_builtin) })),
    };
  }

  const budgetChars = SCOPE_BUDGETS.mcp;
  const budgetTokens = SCOPE_TOKEN_BUDGETS.mcp;
  const rows = db
    .prepare(
      `SELECT id, name, description, scope, trade_id, priority, is_builtin, content
       FROM ai_skills ${where}
       ORDER BY priority DESC, updated_at DESC, id ASC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<{
    id: string;
    name: string;
    description: string;
    scope: AiSkillScope;
    trade_id: string | null;
    priority: number;
    is_builtin: number;
    content: string;
  }>;

  const selected: Array<{
    id: string;
    name: string;
    description: string;
    scope: AiSkillScope;
    trade_id: string | null;
    priority: number;
    is_builtin: boolean;
    content: string;
    estimated_tokens: number;
  }> = [];
  let usedChars = 0;
  let usedTokens = 0;
  let truncated = false;

  for (const r of rows) {
    const len = r.content.length;
    const tokens = estimateTokens(r.content);
    if (usedTokens + tokens > budgetTokens) {
      truncated = true;
      break;
    }
    usedChars += len;
    usedTokens += tokens;
    selected.push({ ...r, is_builtin: Boolean(r.is_builtin), estimated_tokens: tokens });
  }

  return {
    mode: "content" as const,
    scope,
    total,
    limit,
    offset,
    truncated,
    used_chars: usedChars,
    budget_chars: budgetChars,
    used_tokens: usedTokens,
    budget_tokens: budgetTokens,
    skills: selected,
  };
}

export function createSkill(actorId: string, input: CreateAiSkillInput): AiSkillListItem {
  const name = String(input.name ?? "").trim();
  if (!name || name.length > 80) throw new AppError(422, "validation_failed", "技能名稱須為 1–80 字元");
  const description = String(input.description ?? "").trim();
  if (!description || description.length > 200) throw new AppError(422, "validation_failed", "適用時機說明（description）須為 1–200 字元");
  const scope = assertValidScope(String(input.scope ?? ""));
  const tradeId = validateOptionalTradeId(input.trade_id);
  const content = String(input.content ?? "").trim();
  if (!content) {
    throw new AppError(422, "validation_failed", "請填寫技能內容");
  }
  const contentTokens = estimateTokens(content);
  if (contentTokens > SKILL_MAX_TOKENS) {
    throw new AppError(422, "validation_failed", `技能內容上限約 ${SKILL_MAX_TOKENS} tokens（目前約 ${contentTokens} tokens）`);
  }
  if (content.length > SKILL_MAX_CHARS) {
    throw new AppError(422, "validation_failed", `技能內容長度超過系統安全上限（${SKILL_MAX_CHARS} 字元）`);
  }
  const priority = validatePriority(input.priority, 100);
  const enabled = input.enabled === undefined ? 1 : input.enabled ? 1 : 0;
  const id = `aisk_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const now = ts();

  withTx(() => {
    db.prepare(
      `INSERT INTO ai_skills (
        id, tenant_id, name, description, scope, trade_id, content,
        enabled, priority, is_builtin, builtin_key, updated_by, created_at, updated_at, archived_at
      ) VALUES (?, 't_demo', ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, NULL)`,
    ).run(id, name, description, scope, tradeId, content, enabled, priority, actorId, now, now);
    audit(actorId, "ai_skill", id, "created", null, JSON.stringify({ name, scope, trade_id: tradeId, priority, enabled: Boolean(enabled) }), null);
  });

  const row = db.prepare("SELECT * FROM ai_skills WHERE id = ?").get(id) as unknown as AiSkillRow;
  const { includedByScope } = computeScopeBudgets();
  return toListItem(row, row.enabled === 1 && row.trade_id === null ? includedByScope[row.scope].has(row.id) : true);
}

export function updateSkill(actorId: string, id: string, input: UpdateAiSkillInput): AiSkillListItem {
  const existing = db.prepare("SELECT * FROM ai_skills WHERE id = ? AND archived_at IS NULL").get(id) as AiSkillRow | undefined;
  if (!existing) throw new AppError(404, "not_found", "找不到指定的 AI 技能");

  const name = input.name !== undefined ? String(input.name).trim() : existing.name;
  if (!name || name.length > 80) throw new AppError(422, "validation_failed", "技能名稱須為 1–80 字元");
  const description = input.description !== undefined ? String(input.description).trim() : existing.description;
  if (!description || description.length > 200) throw new AppError(422, "validation_failed", "適用時機說明（description）須為 1–200 字元");
  const scope = input.scope !== undefined ? assertValidScope(String(input.scope)) : existing.scope;
  const tradeId = input.trade_id !== undefined ? validateOptionalTradeId(input.trade_id) : existing.trade_id;
  const content = input.content !== undefined ? String(input.content).trim() : existing.content;
  if (!content) {
    throw new AppError(422, "validation_failed", "請填寫技能內容");
  }
  const contentTokens = estimateTokens(content);
  if (contentTokens > SKILL_MAX_TOKENS) {
    throw new AppError(422, "validation_failed", `技能內容上限約 ${SKILL_MAX_TOKENS} tokens（目前約 ${contentTokens} tokens）`);
  }
  if (content.length > SKILL_MAX_CHARS) {
    throw new AppError(422, "validation_failed", `技能內容長度超過系統安全上限（${SKILL_MAX_CHARS} 字元）`);
  }
  const priority = input.priority !== undefined ? validatePriority(input.priority, existing.priority) : existing.priority;
  const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled;
  const now = ts();

  withTx(() => {
    db.prepare(
      `UPDATE ai_skills
       SET name = ?, description = ?, scope = ?, trade_id = ?, content = ?,
           enabled = ?, priority = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(name, description, scope, tradeId, content, enabled, priority, actorId, now, id);
    audit(actorId, "ai_skill", id, "updated", JSON.stringify(existing), JSON.stringify({ name, description, scope, trade_id: tradeId, priority, enabled: Boolean(enabled) }), null);
  });

  const updated = db.prepare("SELECT * FROM ai_skills WHERE id = ?").get(id) as unknown as AiSkillRow;
  const { includedByScope } = computeScopeBudgets();
  return toListItem(updated, updated.enabled === 1 && updated.trade_id === null ? includedByScope[updated.scope].has(updated.id) : true);
}

export function resetBuiltinSkill(actorId: string, id: string): AiSkillListItem {
  const existing = db.prepare("SELECT * FROM ai_skills WHERE id = ? AND archived_at IS NULL").get(id) as AiSkillRow | undefined;
  if (!existing) throw new AppError(404, "not_found", "找不到指定的 AI 技能");
  if (!existing.is_builtin || !existing.builtin_key) {
    throw new AppError(400, "not_builtin", "僅系統預設技能可執行還原預設");
  }
  const def = BUILTIN_AI_SKILLS_BY_KEY.get(existing.builtin_key);
  if (!def) throw new AppError(404, "builtin_default_missing", "找不到對應的系統預設範本");
  const now = ts();

  withTx(() => {
    db.prepare(
      `UPDATE ai_skills
       SET name = ?, description = ?, scope = ?, trade_id = ?, content = ?,
           enabled = 1, priority = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
    ).run(def.name, def.description, def.scope, def.trade_id, def.content, def.priority, actorId, now, id);
    audit(actorId, "ai_skill", id, "reset_default", JSON.stringify(existing), JSON.stringify(def), null);
  });

  const updated = db.prepare("SELECT * FROM ai_skills WHERE id = ?").get(id) as unknown as AiSkillRow;
  const { includedByScope } = computeScopeBudgets();
  return toListItem(updated, updated.enabled === 1 && updated.trade_id === null ? includedByScope[updated.scope].has(updated.id) : true);
}

export function archiveSkill(actorId: string, id: string): { ok: true; id: string } {
  const existing = db.prepare("SELECT * FROM ai_skills WHERE id = ? AND archived_at IS NULL").get(id) as AiSkillRow | undefined;
  if (!existing) throw new AppError(404, "not_found", "找不到指定的 AI 技能");
  if (existing.is_builtin) {
    throw new AppError(400, "cannot_delete_builtin", "系統預設技能不可刪除，請改用停用或還原預設");
  }
  const now = ts();

  withTx(() => {
    db.prepare("UPDATE ai_skills SET archived_at = ?, enabled = 0, updated_by = ?, updated_at = ? WHERE id = ?").run(
      now,
      actorId,
      now,
      id,
    );
    audit(actorId, "ai_skill", id, "archived", JSON.stringify(existing), JSON.stringify({ archived_at: now }), null);
  });

  return { ok: true, id };
}

export function restoreSkill(actorId: string, id: string): AiSkillListItem {
  const existing = db.prepare("SELECT * FROM ai_skills WHERE id = ? AND archived_at IS NOT NULL").get(id) as AiSkillRow | undefined;
  if (!existing) throw new AppError(404, "not_found", "找不到已封存的 AI 技能");
  const now = ts();

  withTx(() => {
    db.prepare("UPDATE ai_skills SET archived_at = NULL, enabled = 0, updated_by = ?, updated_at = ? WHERE id = ?").run(
      actorId,
      now,
      id,
    );
    audit(actorId, "ai_skill", id, "restored", JSON.stringify(existing), JSON.stringify({ archived_at: null, enabled: 0 }), null);
  });

  const restored = db.prepare("SELECT * FROM ai_skills WHERE id = ?").get(id) as unknown as AiSkillRow;
  return toListItem(restored, true);
}

export function permanentlyDeleteSkill(actorId: string, id: string): { ok: true; id: string } {
  const existing = db.prepare("SELECT * FROM ai_skills WHERE id = ?").get(id) as AiSkillRow | undefined;
  if (!existing) throw new AppError(404, "not_found", "找不到指定的 AI 技能");
  if (existing.is_builtin) {
    throw new AppError(400, "cannot_delete_builtin", "系統預設技能不可刪除");
  }
  if (!existing.archived_at) {
    throw new AppError(400, "must_archive_first", "請先封存此技能後再執行永久刪除");
  }

  withTx(() => {
    db.prepare("DELETE FROM ai_skills WHERE id = ? AND archived_at IS NOT NULL AND is_builtin = 0").run(id);
    audit(actorId, "ai_skill", id, "deleted_permanently", JSON.stringify(existing), null, null);
  });

  return { ok: true, id };
}
