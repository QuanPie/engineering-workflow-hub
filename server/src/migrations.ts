import type { DatabaseSync } from "node:sqlite";
import { ALL_CASE_STATUSES_SQL } from "./lib/caseStatuses.js";
import { BUILTIN_AI_SKILLS } from "./services/builtinAiSkills.js";

export interface Migration {
  version: string;
  description: string;
  up: (db: DatabaseSync) => void;
}

function addColumnIfMissing(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export const MIGRATIONS: Migration[] = [
  {
    version: "001_locations_aliases",
    description: "Add aliases column to locations",
    up: (db) => {
      addColumnIfMissing(db, "locations", "aliases", "TEXT NOT NULL DEFAULT ''");
    },
  },
  {
    version: "002_users_profile_and_auth",
    description: "Add display_name, org, role, ui_profile, password_hash columns to users",
    up: (db) => {
      const defs: Array<[string, string]> = [
        ["display_name", "TEXT"],
        ["org", "TEXT"],
        ["role", "TEXT NOT NULL DEFAULT 'engineer'"],
        ["ui_profile", "TEXT NOT NULL DEFAULT 'default'"],
        ["password_hash", "TEXT"],
      ];
      for (const [name, def] of defs) {
        addColumnIfMissing(db, "users", name, def);
      }
    },
  },
  {
    version: "003_handover_cases_audit_and_soft_remove",
    description: "Add created_at, updated_at, removed_at, removed_by, rework_reason to handover_cases",
    up: (db) => {
      const defs: Array<[string, string]> = [
        ["created_at", "TEXT NOT NULL DEFAULT ''"],
        ["updated_at", "TEXT NOT NULL DEFAULT ''"],
        ["removed_at", "TEXT"],
        ["removed_by", "TEXT"],
        ["rework_reason", "TEXT"],
      ];
      for (const [name, def] of defs) {
        addColumnIfMissing(db, "handover_cases", name, def);
      }
    },
  },
  {
    version: "004_handovers_signoff_fields",
    description: "Add signer_contact_id, on_behalf_of, completed_by to handovers",
    up: (db) => {
      const defs: Array<[string, string]> = [
        ["signer_contact_id", "TEXT"],
        ["on_behalf_of", "TEXT"],
        ["completed_by", "TEXT"],
      ];
      for (const [name, def] of defs) {
        addColumnIfMissing(db, "handovers", name, def);
      }
    },
  },
  {
    version: "005_cases_status_check_triggers",
    description: "Enforce valid cases.status values via SQLite triggers on existing DBs",
    up: (db) => {
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_cases_status_insert
        BEFORE INSERT ON cases
        WHEN NEW.status NOT IN (${ALL_CASE_STATUSES_SQL})
        BEGIN
          SELECT RAISE(ABORT, 'invalid cases.status');
        END;

        CREATE TRIGGER IF NOT EXISTS trg_cases_status_update
        BEFORE UPDATE OF status ON cases
        WHEN NEW.status NOT IN (${ALL_CASE_STATUSES_SQL})
        BEGIN
          SELECT RAISE(ABORT, 'invalid cases.status');
        END;
      `);
    },
  },
  {
    version: "006_idempotency_keys",
    description: "Add idempotency_keys table for POST duplicate-submit protection",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS idempotency_keys (
          actor TEXT NOT NULL,
          method TEXT NOT NULL,
          path TEXT NOT NULL,
          key TEXT NOT NULL,
          request_hash TEXT NOT NULL,
          status_code INTEGER NOT NULL,
          response_body TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          expires_at TEXT NOT NULL,
          PRIMARY KEY (actor, method, path, key)
        );
        CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires ON idempotency_keys(expires_at);
      `);
    },
  },
  {
    version: "007_sessions_and_perf_indexes",
    description: "Add persistent user_sessions table and unique/performance indexes",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS user_sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (user_id) REFERENCES users(id)
        );
        CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

        CREATE UNIQUE INDEX IF NOT EXISTS idx_cases_tenant_case_no ON cases(tenant_id, case_no);
        CREATE INDEX IF NOT EXISTS idx_cases_visibility ON cases(visibility);
        CREATE INDEX IF NOT EXISTS idx_cases_entered_by ON cases(entered_by);
        CREATE INDEX IF NOT EXISTS idx_case_decisions_case_decided ON case_decisions(case_id, decided_at);
        CREATE INDEX IF NOT EXISTS idx_notifications_user_sent ON notifications(user_id, sent_at);
        CREATE INDEX IF NOT EXISTS idx_handover_assignees_engineer ON handover_assignees(engineer_id);
      `);
    },
  },
  {
    version: "008_cases_contractor_user_id",
    description: "Add contractor_user_id column and index to cases for single-account contractor assignment",
    up: (db) => {
      addColumnIfMissing(db, "cases", "contractor_user_id", "TEXT");
      db.exec("CREATE INDEX IF NOT EXISTS idx_cases_contractor_user ON cases(contractor_user_id);");
    },
  },
  {
    version: "009_evidences_whiteboard_columns",
    description: "Add original_file_path, watermarked_file_path, and board_metadata_json to evidences",
    up: (db) => {
      addColumnIfMissing(db, "evidences", "original_file_path", "TEXT");
      addColumnIfMissing(db, "evidences", "watermarked_file_path", "TEXT");
      addColumnIfMissing(db, "evidences", "board_metadata_json", "TEXT");
      db.exec(`
        UPDATE evidences
        SET original_file_path = COALESCE(original_file_path, storage_path),
            watermarked_file_path = COALESCE(watermarked_file_path, storage_path)
        WHERE original_file_path IS NULL OR watermarked_file_path IS NULL;
      `);
    },
  },
  {
    version: "011_bot_event_engine",
    description: "Add channel_bind_codes, group_bindings, and bot_message_contexts tables",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS channel_bind_codes (
          code TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          expires_at TEXT NOT NULL,
          consumed_at TEXT,
          consumed_channel TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_channel_bind_codes_user ON channel_bind_codes(user_id);

        CREATE TABLE IF NOT EXISTS group_bindings (
          id TEXT PRIMARY KEY,
          platform TEXT NOT NULL CHECK (platform IN ('telegram', 'line')),
          group_chat_id TEXT NOT NULL,
          group_type TEXT NOT NULL CHECK (group_type IN ('internal', 'external')),
          contractor_id TEXT,
          default_actor_id TEXT REFERENCES users(id),
          active INTEGER NOT NULL DEFAULT 1,
          created_by TEXT NOT NULL REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (platform, group_chat_id)
        );
        CREATE INDEX IF NOT EXISTS idx_group_bindings_lookup ON group_bindings(platform, group_chat_id, active);

        CREATE TABLE IF NOT EXISTS bot_message_contexts (
          platform TEXT NOT NULL CHECK (platform IN ('telegram', 'line')),
          chat_id TEXT NOT NULL,
          message_id TEXT NOT NULL,
          case_id TEXT NOT NULL REFERENCES cases(id),
          pending_action TEXT,
          actor_user_id TEXT,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          PRIMARY KEY (platform, chat_id, message_id)
        );
        CREATE INDEX IF NOT EXISTS idx_bot_message_contexts_chat ON bot_message_contexts(platform, chat_id, expires_at);
      `);
    },
  },
  {
    version: "012_system_settings",
    description: "Add system_settings table for admin-managed Bot credentials",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS system_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_by TEXT REFERENCES users(id),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
    },
  },
  {
    version: "013_route_a_mcp_micro_ai",
    description: "Add ai_call_logs (with result_bytes/truncated/aborted) and mcp_api_tokens tables",
    up: (db) => {
      const existing = db
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ai_call_logs'")
        .get() as { sql?: string } | undefined;

      if (existing) {
        const cols = (db.prepare("PRAGMA table_info(ai_call_logs)").all() as Array<{ name: string }>).map(
          (c) => c.name,
        );
        const colSet = new Set(cols);
        const hasAbortedCheck = Boolean(existing.sql && existing.sql.includes("'aborted'"));
        if (!colSet.has("result_bytes") || !colSet.has("truncated") || !hasAbortedCheck) {
          db.exec(`
            CREATE TABLE ai_call_logs_new (
              id TEXT PRIMARY KEY,
              tenant_id TEXT NOT NULL DEFAULT 't_demo',
              actor_id TEXT NOT NULL REFERENCES users(id),
              feature TEXT NOT NULL,
              provider TEXT,
              model TEXT,
              tool_name TEXT,
              args_hash TEXT,
              result_bytes INTEGER,
              truncated INTEGER NOT NULL DEFAULT 0,
              status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'blocked', 'aborted')),
              latency_ms INTEGER NOT NULL DEFAULT 0,
              prompt_tokens INTEGER,
              completion_tokens INTEGER,
              error_message TEXT,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
          `);
          const copyCols = [
            "id",
            "tenant_id",
            "actor_id",
            "feature",
            "provider",
            "model",
            "tool_name",
            "args_hash",
            "result_bytes",
            "truncated",
            "status",
            "latency_ms",
            "prompt_tokens",
            "completion_tokens",
            "error_message",
            "created_at",
          ].filter((c) => colSet.has(c));
          if (copyCols.length > 0) {
            const list = copyCols.join(", ");
            db.exec(`INSERT INTO ai_call_logs_new (${list}) SELECT ${list} FROM ai_call_logs;`);
          }
          db.exec("DROP TABLE ai_call_logs;");
          db.exec("ALTER TABLE ai_call_logs_new RENAME TO ai_call_logs;");
        }
      } else {
        db.exec(`
          CREATE TABLE IF NOT EXISTS ai_call_logs (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL DEFAULT 't_demo',
            actor_id TEXT NOT NULL REFERENCES users(id),
            feature TEXT NOT NULL,
            provider TEXT,
            model TEXT,
            tool_name TEXT,
            args_hash TEXT,
            result_bytes INTEGER,
            truncated INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'blocked', 'aborted')),
            latency_ms INTEGER NOT NULL DEFAULT 0,
            prompt_tokens INTEGER,
            completion_tokens INTEGER,
            error_message TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);
      }

      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_ai_call_logs_created ON ai_call_logs(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_ai_call_logs_actor_feature ON ai_call_logs(actor_id, feature, created_at DESC);

        CREATE TABLE IF NOT EXISTS mcp_api_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id),
          name TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          last_used_at TEXT,
          expires_at TEXT,
          revoked_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_mcp_api_tokens_user ON mcp_api_tokens(user_id, revoked_at);
      `);
    },
  },
  {
    version: "014_phase_b2_mcp",
    description: "Phase B2.0: add scopes_json/tenant_id to mcp_api_tokens and token_id to ai_call_logs",
    up: (db) => {
      addColumnIfMissing(db, "mcp_api_tokens", "scopes_json", `TEXT NOT NULL DEFAULT '["read"]'`);
      addColumnIfMissing(db, "mcp_api_tokens", "tenant_id", "TEXT NOT NULL DEFAULT 't_demo'");
      addColumnIfMissing(db, "ai_call_logs", "token_id", "TEXT");
      db.exec("CREATE INDEX IF NOT EXISTS idx_ai_call_logs_token ON ai_call_logs(token_id, created_at DESC);");
    },
  },
  {
    version: "015_ai_skills_and_feature_routes",
    description: "Add ai_skills table, seed built-in default skills, and migrate legacy ai_site_rules_text",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS ai_skills (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL DEFAULT 't_demo',
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          scope TEXT NOT NULL CHECK (scope IN ('all', 'photo_prefill', 'case_field_assist', 'mcp')),
          trade_id TEXT NULL,
          content TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          priority INTEGER NOT NULL DEFAULT 100,
          is_builtin INTEGER NOT NULL DEFAULT 0,
          builtin_key TEXT NULL,
          updated_by TEXT NULL REFERENCES users(id),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          archived_at TEXT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ai_skills_scope_enabled
          ON ai_skills (tenant_id, scope, enabled, priority DESC);
        CREATE INDEX IF NOT EXISTS idx_ai_skills_trade
          ON ai_skills (tenant_id, trade_id);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_skills_builtin_key
          ON ai_skills (tenant_id, builtin_key)
          WHERE builtin_key IS NOT NULL;
      `);

      const now = new Date().toISOString();
      const existsBuiltin = db.prepare("SELECT 1 FROM ai_skills WHERE tenant_id = ? AND builtin_key = ?");
      const insertSkill = db.prepare(
        `INSERT INTO ai_skills (
          id, tenant_id, name, description, scope, trade_id, content,
          enabled, priority, is_builtin, builtin_key, updated_by, created_at, updated_at, archived_at
        ) VALUES (?, 't_demo', ?, ?, ?, ?, ?, 1, ?, ?, ?, NULL, ?, ?, NULL)`,
      );

      for (const s of BUILTIN_AI_SKILLS) {
        const found = existsBuiltin.get("t_demo", s.builtin_key);
        if (!found) {
          insertSkill.run(s.id, s.name, s.description, s.scope, s.trade_id, s.content, s.priority, 1, s.builtin_key, now, now);
        }
      }

      const legacyRow = db
        .prepare("SELECT value FROM system_settings WHERE key = 'ai_site_rules_text'")
        .get() as { value: string } | undefined;
      const legacyText = legacyRow?.value?.trim() ?? "";
      if (legacyText) {
        const existingLegacy = db.prepare("SELECT 1 FROM ai_skills WHERE id = ?").get("aisk_legacy_site_rules");
        if (!existingLegacy) {
          insertSkill.run(
            "aisk_legacy_site_rules",
            "全域工地規則（遷移）",
            "由舊版全域工地規則自動遷移",
            "all",
            null,
            legacyText.slice(0, 1500),
            200,
            0,
            null,
            now,
            now,
          );
        }
        db.prepare("UPDATE system_settings SET value = '', updated_at = ? WHERE key = 'ai_site_rules_text'").run(now);
      }
    },
  },
  {
    version: "016_phase_b2_2_mcp_proposals",
    description: "Phase B2.2: add mcp_action_proposals staging table for governed write proposals",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS mcp_action_proposals (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL DEFAULT 't_demo',
          proposal_type TEXT NOT NULL CHECK (proposal_type IN ('case_draft', 'dispatch_plan', 'internal_note')),
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
          created_by_user_id TEXT NOT NULL REFERENCES users(id),
          created_by_token_id TEXT REFERENCES mcp_api_tokens(id),
          target_case_id TEXT REFERENCES cases(id),
          title TEXT NOT NULL,
          summary_text TEXT NOT NULL DEFAULT '',
          payload_json TEXT NOT NULL,
          idempotency_key TEXT NOT NULL,
          reviewed_by TEXT REFERENCES users(id),
          reviewed_at TEXT,
          review_note TEXT,
          applied_result_json TEXT,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_mcp_proposals_status_exp ON mcp_action_proposals(status, expires_at);
        CREATE INDEX IF NOT EXISTS idx_mcp_proposals_user_status ON mcp_action_proposals(created_by_user_id, status);
      `);
    },
  },
  {
    version: "017_users_avatar_config",
    description: "Add avatar_config_json column to users",
    up: (db) => {
      addColumnIfMissing(db, "users", "avatar_config_json", "TEXT");
    },
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = new Set(
    (db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: string }>).map((r) => r.version),
  );

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec("BEGIN");
    try {
      m.up(db);
      db.prepare("INSERT INTO schema_migrations (version, description) VALUES (?, ?)").run(m.version, m.description);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}
