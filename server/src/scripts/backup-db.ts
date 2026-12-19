import { existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { DATABASE_PATH } from "../config.js";

const CORE_TABLES = ["cases", "handovers", "evidences", "audit_logs", "users"] as const;

function timestampSlug(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const taipei = new Date(date.toLocaleString("en-US", { timeZone: "Asia/Taipei" }));
  return `${taipei.getFullYear()}${pad(taipei.getMonth() + 1)}${pad(taipei.getDate())}-${pad(taipei.getHours())}${pad(taipei.getMinutes())}${pad(taipei.getSeconds())}`;
}

function sqlStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function readTableCounts(db: DatabaseSync): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const table of CORE_TABLES) {
    const exists = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!exists) {
      counts[table] = -1;
      continue;
    }
    const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
    counts[table] = row.n;
  }
  return counts;
}

export function createBackup(sourcePath: string, backupDir: string): string {
  const resolvedSource = resolve(sourcePath);
  if (!existsSync(resolvedSource)) {
    throw new Error(`Source database not found: ${resolvedSource}`);
  }
  if (!existsSync(backupDir)) mkdirSync(backupDir, { recursive: true });
  const backupPath = join(backupDir, `app-${timestampSlug()}.db`);
  if (existsSync(backupPath)) {
    throw new Error(`Backup target already exists: ${backupPath}`);
  }

  const sourceDb = new DatabaseSync(resolvedSource);
  try {
    sourceDb.exec("PRAGMA busy_timeout = 5000;");
    sourceDb.exec(`VACUUM INTO ${sqlStringLiteral(backupPath)};`);
  } catch (err) {
    if (existsSync(backupPath)) rmSync(backupPath, { force: true });
    throw err;
  } finally {
    sourceDb.close();
  }
  return backupPath;
}

export function verifyRestore(sourcePath: string, backupPath: string) {
  const drillPath = join(tmpdir(), `ewms-restore-drill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`);
  const sourceDb = new DatabaseSync(resolve(sourcePath), { readOnly: true });
  const backupDb = new DatabaseSync(resolve(backupPath), { readOnly: true });
  try {
    backupDb.exec(`VACUUM INTO ${sqlStringLiteral(drillPath)};`);
    const drillDb = new DatabaseSync(drillPath, { readOnly: true });
    try {
      const integrity = drillDb.prepare("PRAGMA integrity_check;").get() as { integrity_check: string };
      if (integrity.integrity_check !== "ok") {
        throw new Error(`Restore integrity check failed: ${integrity.integrity_check}`);
      }
      const sourceCounts = readTableCounts(sourceDb);
      const restoreCounts = readTableCounts(drillDb);
      const mismatches = CORE_TABLES.filter((table) => sourceCounts[table] !== restoreCounts[table]);
      return {
        ok: mismatches.length === 0,
        integrity: integrity.integrity_check,
        sourceCounts,
        restoreCounts,
        mismatches,
      };
    } finally {
      drillDb.close();
    }
  } finally {
    backupDb.close();
    sourceDb.close();
    if (existsSync(drillPath)) rmSync(drillPath, { force: true });
  }
}

function main() {
  const args = new Set(process.argv.slice(2));
  const shouldVerify = args.has("--verify");
  const sourcePath = process.env.DATABASE_PATH ?? DATABASE_PATH;
  const backupDir = process.env.BACKUP_DIR ?? join(dirname(resolve(sourcePath)), "backups");

  const backupPath = createBackup(sourcePath, backupDir);
  console.log(`backup_created=${backupPath}`);

  if (shouldVerify) {
    const result = verifyRestore(sourcePath, backupPath);
    console.log(`restore_integrity=${result.integrity}`);
    for (const table of CORE_TABLES) {
      console.log(`count_${table}=${result.restoreCounts[table]} (source=${result.sourceCounts[table]})`);
    }
    if (!result.ok) {
      console.error(`restore_mismatch_tables=${result.mismatches.join(",")}`);
      process.exitCode = 1;
    }
  }
}

const isEntrypoint = Boolean(process.argv[1]) && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  main();
}
