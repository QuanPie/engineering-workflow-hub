import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";
import test from "node:test";
import { withServer } from "./test-helper.js";
import { createBackup, verifyRestore } from "../src/scripts/backup-db.ts";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89,
]);

function makeMultipart(fieldName, filename, bytes, fields = {}, contentType = "image/png") {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, v);
  }
  form.append(fieldName, new Blob([bytes], { type: contentType }), filename);
  return form;
}

test("role=anonymous: F-05/F-06 unauthenticated writes and reads are rejected with 401", async (t) => {
  await withServer(t, async ({ request, createCase }) => {
    createCase("case-anon-1", "eng_1");

    const listRes = await request("/api/cases");
    assert.equal(listRes.status, 401);

    const createRes = await request("/api/cases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ description: "anon attempt" }),
    });
    assert.equal(createRes.status, 401);

    const locRes = await request("/api/cases/case-anon-1/locations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ location_id: "loc_1" }),
    });
    assert.equal(locRes.status, 401);

    const uploadRes = await request("/api/evidence/upload", {
      method: "POST",
      body: makeMultipart("file", "a.png", VALID_PNG, { case_id: "case-anon-1", phase: "before" }),
    });
    assert.equal(uploadRes.status, 401);
  });
});

test("role=third_party: F-07 reporter sees own created case while internal cases remain hidden", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const now = "2026-12-19T00:00:00Z";
    db.prepare(
      `INSERT INTO users (id, login_id, display_name, role, password_hash, status, created_at, updated_at)
       VALUES ('u_tp_verify', 'tp_verify', 'Third Party Verifier', 'third_party',
               (SELECT password_hash FROM users WHERE login_id = 'pm' LIMIT 1), 'active', ?, ?)`,
    ).run(now, now);

    createCase("case-internal-hidden", "eng_1", "processing");
    db.prepare("UPDATE cases SET visibility = 'internal' WHERE id = 'case-internal-hidden'").run();

    const tp = await login("tp_verify");
    const createRes = await request("/api/cases", {
      method: "POST",
      headers: auth(tp, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "third party reported defect" }),
    });
    assert.equal(createRes.status, 201, await createRes.clone().text());
    const created = (await createRes.json()).data;
    assert.equal(created.visibility, "shared");
    assert.equal(created.entered_by, "u_tp_verify");

    const listRes = await request("/api/cases", { headers: auth(tp) });
    assert.equal(listRes.status, 200);
    const ids = (await listRes.json()).data.map((c) => c.id);
    assert.ok(ids.includes(created.id), "third_party must see own created case");
    assert.ok(!ids.includes("case-internal-hidden"), "third_party must not see internal cases");
  });
});

test("role=engineer: F-03 upload validates magic bytes, enforces 20-file limit, and cleans up orphans", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, uploadDir }) => {
    const eng = await login("eng_1");
    createCase("case-upload-1", "eng_1", "processing");

    // Spoofed .jpg containing HTML must fail with 415 and leave zero orphan files.
    const spoofRes = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(eng),
      body: makeMultipart(
        "file",
        "evil.jpg",
        Buffer.from("<html><script>alert(1)</script></html>"),
        { case_id: "case-upload-1", phase: "before" },
        "image/jpeg",
      ),
    });
    assert.equal(spoofRes.status, 415);
    assert.equal(readdirSync(uploadDir).length, 0, "spoofed file must be unlinked");

    // Nonexistent case must fail with 404 and leave zero orphan files.
    const missingCaseRes = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(eng),
      body: makeMultipart("file", "ok.png", VALID_PNG, { case_id: "case-does-not-exist", phase: "before" }),
    });
    assert.equal(missingCaseRes.status, 404);
    assert.equal(readdirSync(uploadDir).length, 0, "file for nonexistent case must be unlinked");

    // Upload 20 valid PNGs -> all 201.
    for (let i = 0; i < 20; i += 1) {
      const okRes = await request("/api/evidence/upload", {
        method: "POST",
        headers: auth(eng),
        body: makeMultipart("file", `ok-${i}.png`, VALID_PNG, { case_id: "case-upload-1", phase: "before" }),
      });
      assert.equal(okRes.status, 201, `upload #${i + 1} failed: ${await okRes.clone().text()}`);
    }
    assert.equal(readdirSync(uploadDir).length, 20);

    // 21st file must fail with 422 and leave still 20 files on disk.
    const overRes = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(eng),
      body: makeMultipart("file", "over.png", VALID_PNG, { case_id: "case-upload-1", phase: "after" }),
    });
    assert.equal(overRes.status, 422);
    assert.equal(readdirSync(uploadDir).length, 20, "21st rejected file must be unlinked");
  });
});

test("role=pm: F-24 cancelling a planned handover releases cases and writes both audit logs", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const caseId = "case-cancel-1";
    createCase(caseId, "eng_1", "internally_closed");
    db.prepare(
      "INSERT OR IGNORE INTO locations (id, project_id, name, drawing_code, created_at) VALUES ('loc-cancel-1', 't_demo', 'Cancel Area', 'DWG-C1', '2026-12-19T00:00:00Z')",
    ).run();

    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Cancel Batch", planned_date: "2026-12-25", location_ids: ["loc-cancel-1"] }),
    });
    assert.equal(createRes.status, 201);
    const handoverId = (await createRes.json()).data.id;

    const addRes = await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [caseId] }),
    });
    assert.equal(addRes.status, 200);
    assert.equal((await addRes.json()).data.added, 1);

    const delRes = await request(`/api/handovers/${handoverId}`, {
      method: "DELETE",
      headers: auth(pm),
    });
    assert.equal(delRes.status, 200);

    const hRow = db.prepare("SELECT status FROM handovers WHERE id = ?").get(handoverId);
    assert.equal(hRow.status, "cancelled");

    const hcRow = db.prepare("SELECT in_scope, removed_at FROM handover_cases WHERE handover_id = ? AND case_id = ?").get(handoverId, caseId);
    assert.equal(hcRow.in_scope, 0);
    assert.ok(hcRow.removed_at, "removed_at must be populated");

    const batchAudit = db.prepare("SELECT action FROM audit_logs WHERE entity_type = 'handover' AND entity_id = ? AND action = 'cancel_handover'").get(handoverId);
    assert.ok(batchAudit, "batch cancel_handover audit must exist");

    const caseAudit = db.prepare("SELECT action FROM audit_logs WHERE entity_type = 'case' AND entity_id = ? AND action = 'handover_cancelled'").get(caseId);
    assert.ok(caseAudit, "case handover_cancelled audit must exist");
  });
});

test("role=admin: F-02 online backup and restore drill preserve integrity and table counts", async (t) => {
  await withServer(t, async ({ databasePath, createCase }) => {
    createCase("case-backup-1", "eng_1", "processing");
    const backupDir = join(tmpdir(), `ewms-backups-${Date.now()}`);
    try {
      const backupPath = createBackup(databasePath, backupDir);
      const result = verifyRestore(databasePath, backupPath);
      assert.equal(result.ok, true);
      assert.equal(result.integrity, "ok");
      assert.deepEqual(result.mismatches, []);
      assert.ok(result.restoreCounts.cases >= 1);
    } finally {
      rmSync(backupDir, { recursive: true, force: true });
    }
  });
});
