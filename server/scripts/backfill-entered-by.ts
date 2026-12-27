import { db, withTx } from "../src/db.js";

const apply = process.argv.includes("--apply");

interface BackfillCandidate {
  case_id: string;
  case_no: string;
  actor_id: string;
}

const totalNull = (
  db.prepare("SELECT COUNT(*) AS cnt FROM cases WHERE entered_by IS NULL").get() as { cnt: number }
).cnt;

const candidates = db
  .prepare(
    `SELECT c.id AS case_id, c.case_no,
            (
              SELECT a.actor_id
              FROM audit_logs a
              JOIN users u ON u.id = a.actor_id
              WHERE a.entity_type = 'case'
                AND a.entity_id = c.id
                AND a.action = 'created'
                AND a.actor_id IS NOT NULL
              ORDER BY a.occurred_at ASC, a.id ASC
              LIMIT 1
            ) AS actor_id
     FROM cases c
     WHERE c.entered_by IS NULL`,
  )
  .all() as Array<{ case_id: string; case_no: string; actor_id: string | null }>;

const recoverable: BackfillCandidate[] = candidates.filter(
  (r): r is BackfillCandidate => typeof r.actor_id === "string" && r.actor_id.length > 0,
);
const unrecoverableCount = totalNull - recoverable.length;

console.log(
  JSON.stringify(
    {
      mode: apply ? "apply" : "dry-run",
      total_null_entered_by: totalNull,
      recoverable_from_audit_logs: recoverable.length,
      left_null_no_audit_proof: unrecoverableCount,
      sample: recoverable.slice(0, 10),
    },
    null,
    2,
  ),
);

if (apply && recoverable.length > 0) {
  const update = db.prepare("UPDATE cases SET entered_by = ? WHERE id = ? AND entered_by IS NULL");
  withTx(() => {
    for (const row of recoverable) {
      update.run(row.actor_id, row.case_id);
    }
  });
  console.log(`Updated ${recoverable.length} case(s).`);
} else if (!apply) {
  console.log("Dry-run only. Re-run with --apply to persist changes.");
}
