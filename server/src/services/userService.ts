import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import {
  parseAvatarConfigJson,
  validateAvatarConfigInput,
  type AvatarConfig,
} from "../lib/avatarCatalog.js";
import { revokeUserTokens, type Role } from "../auth.js";

const scryptAsync = promisify(scrypt);

export type UiProfile = "default" | "restricted" | "engineer";

export interface UserRow {
  id: string;
  login_id: string;
  display_name: string | null;
  org: string | null;
  role: Role;
  ui_profile: UiProfile;
  status: string;
  password_hash: string | null;
  avatar_config_json?: string | null;
}

export class UserError extends AppError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
  }
}

const ROLES: Role[] = ["admin", "pm", "engineer", "third_party", "contractor"];
if (process.env.NODE_ENV === "production" && !process.env.SEED_PASSWORD) {
  throw new Error("SEED_PASSWORD must be explicitly set when NODE_ENV=production");
}
let generatedDevSeedPassword: string | null = null;
function resolveSeedPassword(): string {
  if (process.env.SEED_PASSWORD) return process.env.SEED_PASSWORD;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SEED_PASSWORD must be explicitly set when NODE_ENV=production");
  }
  if (!generatedDevSeedPassword) {
    generatedDevSeedPassword = randomBytes(12).toString("hex");
  }
  return generatedDevSeedPassword;
}
const MIN_PASSWORD_LENGTH = 6;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}

export async function verifyPasswordAsync(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = (await scryptAsync(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(expected, actual);
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return timingSafeEqual(expected, actual);
}

const SEED_USERS: Array<{ id: string; name: string; role: Role; org: string; ui_profile: UiProfile }> = [
  { id: "admin", name: "系統管理員", role: "admin", org: "我方工程部", ui_profile: "default" },
  { id: "admin@site.local", name: "系統管理員", role: "admin", org: "我方工程部", ui_profile: "default" },
  { id: "pm", name: "陳專案", role: "pm", org: "我方工程部", ui_profile: "default" },
  { id: "pm.chen@site.local", name: "陳專案", role: "pm", org: "我方工程部", ui_profile: "default" },
  { id: "u_1", name: "陳專案", role: "pm", org: "我方工程部", ui_profile: "default" },
  { id: "eng_1", name: "王大明", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "eng_2", name: "李小華", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "eng_3", name: "張志豪", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "eng_4", name: "陳建宏", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "eng_5", name: "林家豪", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "eng.wang@site.local", name: "王大明", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "engineer", name: "王大明", role: "engineer", org: "我方工務組", ui_profile: "default" },
  { id: "third_party", name: "第三方單位", role: "third_party", org: "外部協力單位", ui_profile: "restricted" },
  { id: "partner.chang@ext.local", name: "張協力", role: "third_party", org: "外部協力單位", ui_profile: "restricted" },
  { id: "contractor_1", name: "林承攬", role: "contractor", org: "協力水電工程行", ui_profile: "default" },
];

function syncSignerContact(userId: string, name: string, org: string | null, role: Role, profile: UiProfile, status: string) {
  const now = ts();
  const personId = `per_${userId}`;
  const contactId = `pc_${userId}`;
  if (role === "third_party" && profile === "engineer" && status === "active") {
    db.prepare("INSERT OR IGNORE INTO tenants (id, name) VALUES ('t_demo', '預設租戶')").run();
    db.prepare("INSERT OR IGNORE INTO projects (id, tenant_id, name) VALUES ('p_demo', 't_demo', '預設專案')").run();
    db.prepare(
      `INSERT INTO persons (id, name, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, title = excluded.title, updated_at = excluded.updated_at`,
    ).run(personId, name, org || "點交人員", now, now);
    db.prepare(
      `INSERT INTO project_contacts (id, project_id, person_id, title, can_sign_handover, created_at, updated_at)
       VALUES (?, 'p_demo', ?, ?, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, can_sign_handover = 1, updated_at = excluded.updated_at`,
    ).run(contactId, personId, org || "點交人員", now, now);
  } else {
    db.prepare("UPDATE project_contacts SET can_sign_handover = 0, updated_at = ? WHERE id = ?").run(now, contactId);
  }
}

export function ensureSeedUsers() {
  const exists = db.prepare("SELECT display_name FROM users WHERE id = ?");
  const insert = db.prepare(
    `INSERT INTO users (id, login_id, display_name, org, role, ui_profile, status, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
  );
  const fillName = db.prepare("UPDATE users SET display_name = ?, updated_at = ? WHERE id = ? AND (display_name IS NULL OR TRIM(display_name) = '')");
  const now = ts();
  const defaultHash = hashPassword(resolveSeedPassword());
  for (const u of SEED_USERS) {
    const existing = exists.get(u.id) as { display_name: string | null } | undefined;
    if (existing) {
      if (!existing.display_name || !existing.display_name.trim()) {
        fillName.run(u.name, now, u.id);
      }
      continue;
    }
    insert.run(u.id, u.id, u.name, u.org, u.role, u.ui_profile, defaultHash, now, now);
  }
  db.prepare("UPDATE users SET password_hash = ? WHERE password_hash IS NULL").run(defaultHash);
  db.prepare("DELETE FROM project_contacts WHERE id = 'pc_signer'").run();
  db.prepare("DELETE FROM users WHERE id = 'signer'").run();
  db.prepare("UPDATE project_contacts SET can_sign_handover = 0 WHERE id IN ('pc_signer_owner', 'pc_signer_cm')").run();
  const extEngineers = db.prepare("SELECT id, display_name, org, role, ui_profile, status FROM users WHERE role = 'third_party' AND ui_profile = 'engineer'").all() as Array<{
    id: string;
    display_name: string;
    org: string | null;
    role: Role;
    ui_profile: UiProfile;
    status: string;
  }>;
  for (const su of extEngineers) {
    syncSignerContact(su.id, su.display_name, su.org, su.role, su.ui_profile, su.status);
  }
}

export function findUserByLogin(loginId: string): UserRow | undefined {
  const key = loginId.trim();
  return db
    .prepare("SELECT * FROM users WHERE lower(login_id) = lower(?) OR lower(id) = lower(?)")
    .get(key, key) as UserRow | undefined;
}

export function findUserById(id: string): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
}

export function isExternalEngineer(user: Pick<UserRow, "role" | "ui_profile">): boolean {
  return user.role === "third_party" && user.ui_profile === "engineer";
}

export function effectiveRole(user: Pick<UserRow, "role" | "ui_profile">): Role {
  return isExternalEngineer(user) ? "engineer" : user.role;
}

function normalizeProfile(role: Role, profile: unknown): UiProfile {
  if (role !== "third_party") return "default";
  return profile === "engineer" ? "engineer" : "restricted";
}

function assertPassword(password: unknown): string {
  const p = String(password ?? "");
  if (p.length < MIN_PASSWORD_LENGTH) throw new UserError(422, "weak_password", `密碼至少 ${MIN_PASSWORD_LENGTH} 碼`);
  return p;
}

function assertRole(role: unknown): Role {
  if (!ROLES.includes(role as Role)) throw new UserError(422, "invalid_role", "角色不正確");
  return role as Role;
}

export function listUsers() {
  const users = db
    .prepare(
      `SELECT id, login_id, display_name, org, role, ui_profile, status, avatar_config_json
       FROM users ORDER BY created_at, login_id`,
    )
    .all() as Array<{
    id: string;
    login_id: string;
    display_name: string | null;
    org: string | null;
    role: string;
    ui_profile: string;
    status: string;
    avatar_config_json: string | null;
  }>;
  const boundRows = db
    .prepare(
      `SELECT user_id, channel FROM user_channels
       WHERE channel IN ('telegram', 'line')
         AND (address IS NOT NULL OR line_identity_id IS NOT NULL)`,
    )
    .all() as Array<{ user_id: string; channel: string }>;
  const boundMap = new Map<string, string[]>();
  for (const row of boundRows) {
    const list = boundMap.get(row.user_id) ?? [];
    if (!list.includes(row.channel)) list.push(row.channel);
    boundMap.set(row.user_id, list);
  }
  return users.map(({ avatar_config_json, ...u }) => ({
    ...u,
    avatar_config: parseAvatarConfigJson(avatar_config_json),
    bound_channels: boundMap.get(u.id) ?? [],
  }));
}

export function listContractorUsers() {
  const rows = db
    .prepare(
      `SELECT id, login_id, display_name, org, role, ui_profile, status, avatar_config_json
       FROM users
       WHERE role = 'contractor' AND status = 'active'
       ORDER BY display_name, login_id`,
    )
    .all() as Array<{
    id: string;
    login_id: string;
    display_name: string | null;
    org: string | null;
    role: string;
    ui_profile: string;
    status: string;
    avatar_config_json: string | null;
  }>;
  return rows.map(({ avatar_config_json, ...u }) => ({
    ...u,
    avatar_config: parseAvatarConfigJson(avatar_config_json),
  }));
}

export function updateUserAvatar(
  userId: string,
  rawInput: unknown,
): { id: string; avatarConfig: AvatarConfig | null } {
  const validated = validateAvatarConfigInput(rawInput);
  if (!validated.ok) {
    throw new UserError(400, "invalid_avatar_config", validated.message);
  }
  const nextJson = validated.value ? JSON.stringify(validated.value) : null;
  withTx(() => {
    const user = findUserById(userId);
    if (!user) throw new UserError(404, "not_found", "使用者不存在");
    const prevJson = user.avatar_config_json ?? null;
    db.prepare("UPDATE users SET avatar_config_json = ?, updated_at = ? WHERE id = ?").run(
      nextJson,
      ts(),
      userId,
    );
    audit(userId, "user", userId, "avatar_updated", prevJson, nextJson, null);
  });
  return { id: userId, avatarConfig: validated.value };
}

export function createUser(input: Record<string, unknown>) {
  const loginId = String(input.login_id ?? "").trim();
  const name = String(input.display_name ?? "").trim();
  if (!loginId || !name) throw new UserError(422, "validation_failed", "姓名與帳號必填");
  if (findUserByLogin(loginId)) throw new UserError(409, "duplicate_login", "此帳號已存在");
  const role = assertRole(input.role);
  const password = assertPassword(input.password);
  const id = `u_${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const now = ts();
  const orgVal = String(input.org ?? "").trim() || null;
  const profile = normalizeProfile(role, input.ui_profile);
  withTx(() => {
    db.prepare(
      `INSERT INTO users (id, login_id, display_name, org, role, ui_profile, status, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    ).run(
      id,
      loginId,
      name,
      orgVal,
      role,
      profile,
      hashPassword(password),
      now,
      now,
    );
    syncSignerContact(id, name, orgVal, role, profile, "active");
  });
  return id;
}

export function updateUser(id: string, input: Record<string, unknown>, actor: string) {
  const user = findUserById(id);
  if (!user) throw new UserError(404, "not_found", "使用者不存在");
  const role = input.role === undefined ? user.role : assertRole(input.role);
  const status = input.status === undefined ? user.status : input.status === "active" ? "active" : "disabled";
  if (user.id === actor && (status !== "active" || role !== user.role)) {
    throw new UserError(409, "self_lockout", "不可停用或變更自己的角色");
  }
  const profile = normalizeProfile(role, input.ui_profile === undefined ? user.ui_profile : input.ui_profile);
  const hash = input.password ? hashPassword(assertPassword(input.password)) : user.password_hash;
  const nextName = input.display_name === undefined ? (user.display_name ?? user.login_id) : String(input.display_name).trim();
  const nextOrg = input.org === undefined ? user.org : String(input.org).trim() || null;
  withTx(() => {
    db.prepare(
      `UPDATE users SET display_name = ?, org = ?, role = ?, ui_profile = ?, status = ?, password_hash = ?, updated_at = ? WHERE id = ?`,
    ).run(
      nextName,
      nextOrg,
      role,
      profile,
      status,
      hash,
      ts(),
      id,
    );
    syncSignerContact(id, nextName, nextOrg, role, profile, status);
  });
  if (Boolean(input.password) || role !== user.role || status !== user.status) {
    revokeUserTokens(id);
  }
}
