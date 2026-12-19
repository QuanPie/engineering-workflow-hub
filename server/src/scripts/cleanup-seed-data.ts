import fs from "node:fs";
import path from "node:path";
import { UPLOAD_DIR } from "../config.js";
import { db } from "../db.js";
import { ts } from "../lib/activity.js";

const apply = process.argv.includes("--apply");

interface UserRow {
  id: string;
  login_id: string;
  display_name: string | null;
  role: string;
  status: string;
}

interface OrgRow {
  id: string;
  name: string;
  created_at: string;
}

interface EvidenceRow {
  id: string;
  storage_path: string;
  voided: number;
}

function main() {
  console.log(`[cleanup-seed-data] mode: ${apply ? "APPLY (modifying DB)" : "DRY-RUN (read-only)"}`);

  // 1. Duplicate users by display_name & legacy role mismatch
  const users = db
    .prepare("SELECT id, login_id, display_name, role, status FROM users WHERE status = 'active' ORDER BY display_name, id")
    .all() as unknown as UserRow[];

  const byName = new Map<string, UserRow[]>();
  for (const u of users) {
    const key = (u.display_name ?? "").trim();
    if (!key) continue;
    const list = byName.get(key) ?? [];
    list.push(u);
    byName.set(key, list);
  }

  console.log("\n=== 1. Duplicate Active Users (by display_name) ===");
  let dupUserCount = 0;
  for (const [name, list] of byName.entries()) {
    if (list.length > 1) {
      dupUserCount++;
      console.log(`- ${name}: ${list.map((u) => `${u.id} (${u.login_id}, role=${u.role})`).join(", ")}`);
    }
  }
  if (dupUserCount === 0) console.log("(none)");

  const pm1 = users.find((u) => u.id === "pm_1" && u.role !== "pm");
  if (pm1) {
    console.log(`- Role mismatch: pm_1 currently has role='${pm1.role}' (expected 'pm')`);
  }

  // 2. Duplicate organizations by name
  const orgs = db
    .prepare("SELECT id, name, created_at FROM organizations ORDER BY name, created_at, id")
    .all() as unknown as OrgRow[];

  const orgsByName = new Map<string, OrgRow[]>();
  for (const o of orgs) {
    const key = o.name.trim();
    if (!key) continue;
    const list = orgsByName.get(key) ?? [];
    list.push(o);
    orgsByName.set(key, list);
  }

  const orgMerges: Array<{ name: string; keepId: string; removeIds: string[] }> = [];
  console.log("\n=== 2. Duplicate Organizations (Contractors) ===");
  for (const [name, list] of orgsByName.entries()) {
    if (list.length > 1) {
      const [keep, ...dups] = list;
      orgMerges.push({ name, keepId: keep.id, removeIds: dups.map((d) => d.id) });
      console.log(`- ${name}: keep=${keep.id}, merge+remove=[${dups.map((d) => d.id).join(", ")}]`);
    }
  }
  if (orgMerges.length === 0) console.log("(none)");

  // 3. Evidences pointing to missing files on disk
  const evidences = db
    .prepare("SELECT id, storage_path, voided FROM evidences WHERE voided = 0")
    .all() as unknown as EvidenceRow[];

  const missingEvidences: EvidenceRow[] = [];
  for (const ev of evidences) {
    const fileName = path.basename(ev.storage_path);
    const fullPath = path.join(UPLOAD_DIR, fileName);
    if (!fs.existsSync(fullPath)) {
      missingEvidences.push(ev);
    }
  }

  console.log("\n=== 3. Active Evidences With Missing Files ===");
  for (const ev of missingEvidences) {
    console.log(`- ${ev.id}: ${ev.storage_path}`);
  }
  if (missingEvidences.length === 0) console.log("(none)");

  if (!apply) {
    console.log("\nDry-run complete. Re-run with --apply to merge duplicate organizations and soft-void missing evidences.");
    console.log("Note: Duplicate users and pm_1 role mismatch are reported for manual review to avoid breaking logins/references.");
    return;
  }

  const now = ts();
  db.exec("BEGIN");
  try {
    for (const m of orgMerges) {
      for (const dupId of m.removeIds) {
        db.prepare("UPDATE cases SET contractor_party_id = ?, updated_at = ? WHERE contractor_party_id = ?").run(
          m.keepId,
          now,
          dupId,
        );
        db.prepare("UPDATE project_parties SET organization_id = ? WHERE organization_id = ?").run(m.keepId, dupId);
        db.prepare("DELETE FROM organizations WHERE id = ?").run(dupId);
      }
    }

    for (const ev of missingEvidences) {
      db.prepare("UPDATE evidences SET voided = 1, void_reason = ?, updated_at = ? WHERE id = ?").run(
        "missing_file_cleanup",
        now,
        ev.id,
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  console.log(`\nApplied: merged ${orgMerges.length} duplicate org group(s), soft-voided ${missingEvidences.length} missing evidence row(s).`);
}

main();
