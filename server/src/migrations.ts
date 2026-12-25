import type { DatabaseSync } from "node:sqlite";
import { ALL_CASE_STATUSES_SQL } from "./lib/caseStatuses.js";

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
    version: "010_case_comments",
    description: "Add case_comments table and indexes for comments, internal notes, and @mentions",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS case_comments (
          id TEXT PRIMARY KEY,
          case_id TEXT NOT NULL REFERENCES cases(id),
          author_id TEXT NOT NULL REFERENCES users(id),
          visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal')),
          body TEXT NOT NULL,
          mentions_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          edited_at TEXT,
          deleted_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_case_comments_case_created ON case_comments(case_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_case_comments_author ON case_comments(author_id);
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
