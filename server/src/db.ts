import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DATABASE_PATH } from "./config.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const dbDir = dirname(DATABASE_PATH);
if (!existsSync(dbDir)) mkdirSync(dbDir, { recursive: true });

export const db = new DatabaseSync(DATABASE_PATH);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA foreign_keys = ON;");
const schemaPath = existsSync(join(__dirname, "schema.sql"))
  ? join(__dirname, "schema.sql")
  : join(__dirname, "..", "src", "schema.sql");
db.exec(readFileSync(schemaPath, "utf8"));

const locationCols = db.prepare("PRAGMA table_info(locations)").all() as Array<{ name: string }>;
if (!locationCols.some((c) => c.name === "aliases")) {
  db.exec("ALTER TABLE locations ADD COLUMN aliases TEXT NOT NULL DEFAULT '';");
}

const userCols = db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
const userColumnDefs: Array<[string, string]> = [
  ["display_name", "TEXT"],
  ["org", "TEXT"],
  ["role", "TEXT NOT NULL DEFAULT 'engineer'"],
  ["ui_profile", "TEXT NOT NULL DEFAULT 'default'"],
  ["password_hash", "TEXT"],
];
for (const [name, def] of userColumnDefs) {
  if (!userCols.some((c) => c.name === name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def};`);
}

const handoverCaseCols = db.prepare("PRAGMA table_info(handover_cases)").all() as Array<{ name: string }>;
if (!handoverCaseCols.some((c) => c.name === "created_at")) {
  db.exec("ALTER TABLE handover_cases ADD COLUMN created_at TEXT NOT NULL DEFAULT '';");
}
if (!handoverCaseCols.some((c) => c.name === "updated_at")) {
  db.exec("ALTER TABLE handover_cases ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';");
}
if (!handoverCaseCols.some((c) => c.name === "removed_at")) {
  db.exec("ALTER TABLE handover_cases ADD COLUMN removed_at TEXT;");
}
if (!handoverCaseCols.some((c) => c.name === "removed_by")) {
  db.exec("ALTER TABLE handover_cases ADD COLUMN removed_by TEXT;");
}
if (!handoverCaseCols.some((c) => c.name === "rework_reason")) {
  db.exec("ALTER TABLE handover_cases ADD COLUMN rework_reason TEXT;");
}

const handoverCols = db.prepare("PRAGMA table_info(handovers)").all() as Array<{ name: string }>;
for (const [name, def] of [["signer_contact_id", "TEXT"], ["on_behalf_of", "TEXT"], ["completed_by", "TEXT"]]) {
  if (!handoverCols.some((c) => c.name === name)) db.exec(`ALTER TABLE handovers ADD COLUMN ${name} ${def};`);
}
