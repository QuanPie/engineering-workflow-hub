import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DATABASE_PATH } from "./config.js";
import { runMigrations } from "./migrations.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const dbDir = dirname(DATABASE_PATH);
if (!existsSync(dbDir)) mkdirSync(dbDir, { recursive: true });

export const db = new DatabaseSync(DATABASE_PATH);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA synchronous = NORMAL;");
db.exec("PRAGMA temp_store = MEMORY;");
db.exec("PRAGMA cache_size = -16000;");
db.exec("PRAGMA mmap_size = 67108864;");

const schemaPath = existsSync(join(__dirname, "schema.sql"))
  ? join(__dirname, "schema.sql")
  : join(__dirname, "..", "src", "schema.sql");
db.exec(readFileSync(schemaPath, "utf8"));
runMigrations(db);

let txDepth = 0;

export function withTx<T>(fn: () => T): T {
  const depth = txDepth;
  const useSavepoint = depth > 0 || db.isTransaction;
  const savepoint = `sp_${depth}`;
  txDepth += 1;
  db.exec(useSavepoint ? `SAVEPOINT ${savepoint}` : "BEGIN");
  try {
    const result = fn();
    db.exec(useSavepoint ? `RELEASE SAVEPOINT ${savepoint}` : "COMMIT");
    return result;
  } catch (err) {
    db.exec(useSavepoint ? `ROLLBACK TO SAVEPOINT ${savepoint}` : "ROLLBACK");
    if (useSavepoint) db.exec(`RELEASE SAVEPOINT ${savepoint}`);
    throw err;
  } finally {
    txDepth -= 1;
  }
}
