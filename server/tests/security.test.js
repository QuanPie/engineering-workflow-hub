import assert from "node:assert/strict";
import test from "node:test";
import { insertEvidence, withServer } from "./test-helper.js";

test("health stays public, guarded read APIs require authentication", async (t) => {
  await withServer(t, async ({ request }) => {
    assert.equal((await request("/api/health")).status, 200);
    for (const path of ["/api/cases", "/api/dashboard/stats", "/api/handovers", "/api/locations", "/api/notifications"]) {
      assert.equal((await request(path)).status, 401, `${path} should require a session`);
    }
  });
});

test("engineer case visibility is scoped and manager operations reject engineer roles", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase }) => {
    createCase("owned-by-one", "eng_1");
    createCase("owned-by-two", "eng_2");
    const engineer = await login("eng_1");
    const list = await request("/api/cases", { headers: auth(engineer) });
    assert.equal(list.status, 200);
    const ids = (await list.json()).data.map((row) => row.id);
    assert.ok(ids.includes("owned-by-one"));
    assert.ok(!ids.includes("owned-by-two"));
    for (const suffix of ["assign", "internal-close", "handover"]) {
      const response = await request(`/api/cases/owned-by-one/${suffix}`, {
        method: "POST", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({}),
      });
      assert.equal(response.status, 403, `${suffix} must be PM-only`);
    }
  });
});

test("case creation, assignment, submission and close ignore spoofed actor fields", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase, uploadDir }) => {
    const pm = await login("pm");
    const engineer = await login("eng_1");
    const created = await request("/api/cases", {
      method: "POST", headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "created securely", entered_by: "attacker" }),
    });
    assert.equal(created.status, 201);
    const createdRow = (await created.json()).data;
    assert.equal(createdRow.entered_by, "pm");

    const caseId = "spoofed-workflow";
    createCase(caseId, "eng_1");
    const assigned = await request(`/api/cases/${caseId}/assign`, {
      method: "POST", headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ responsible_engineer_id: "eng_1", decided_by: "attacker", changed_by: "attacker" }),
    });
    assert.equal(assigned.status, 200);
    assert.equal(db.prepare("SELECT decided_by FROM case_decisions WHERE case_id = ?").get(caseId).decided_by, "pm");

    await insertEvidence(db, uploadDir, { id: "before-proof", caseId, uploadedBy: "pm", phase: "before" });
    await insertEvidence(db, uploadDir, { id: "after-proof", caseId, uploadedBy: "pm", phase: "after" });
    const submitted = await request(`/api/cases/${caseId}/submit`, {
      method: "POST", headers: auth(engineer, { "content-type": "application/json" }),
      body: JSON.stringify({ changed_by: "attacker", entered_by: "attacker" }),
    });
    assert.equal(submitted.status, 200);
    assert.equal(db.prepare("SELECT changed_by FROM case_status_history WHERE case_id = ? AND to_status = 'submitted'").get(caseId).changed_by, "eng_1");

    const closed = await request(`/api/cases/${caseId}/internal-close`, {
      method: "POST", headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ cause_id: "cause-test", decided_by: "attacker" }),
    });
    assert.equal(closed.status, 200);
    assert.equal(db.prepare("SELECT decided_by FROM case_decisions WHERE case_id = ? ORDER BY decided_at DESC LIMIT 1").get(caseId).decided_by, "pm");
    assert.equal(db.prepare("SELECT changed_by FROM case_status_history WHERE case_id = ? AND to_status = 'internally_closed'").get(caseId).changed_by, "pm");
  });
});

test("evidence files are private and limited to PM or the responsible engineer", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase, uploadDir }) => {
    createCase("evidence-owner", "eng_1");
    await insertEvidence(db, uploadDir, { id: "protected-file", caseId: "evidence-owner" });
    assert.equal((await request("/api/evidence/protected-file/file")).status, 401);
    const pm = await login("pm");
    const owner = await login("eng_1");
    const other = await login("eng_2");
    assert.equal((await request("/uploads/protected-file.txt")).status, 404);
    const pmResponse = await request("/api/evidence/protected-file/file", { headers: auth(pm) });
    assert.equal(pmResponse.status, 200);
    assert.match(await pmResponse.text(), /contents for protected-file/);
    assert.equal((await request("/api/evidence/protected-file/file", { headers: auth(owner) })).status, 200);
    assert.equal((await request("/api/evidence/protected-file/file", { headers: auth(other) })).status, 404);
  });
});

test("evidence upload records the authenticated actor despite body spoofing", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    createCase("upload-case", "eng_1");
    const pm = await login("pm");
    const form = new FormData();
    form.set("case_id", "upload-case");
    form.set("phase", "before");
    form.set("uploaded_by", "attacker");
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
      0x89,
    ]);
    form.set("file", new Blob([validPng], { type: "image/png" }), "evidence.png");
    const response = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(pm),
      body: form,
    });
    assert.equal(response.status, 201);
    const evidenceId = (await response.json()).data.evidence_id;
    assert.equal(db.prepare("SELECT uploaded_by FROM evidences WHERE id = ?").get(evidenceId).uploaded_by, "pm");
    assert.equal(
      db.prepare("SELECT actor_id FROM audit_logs WHERE entity_type = 'evidence' AND entity_id = ? AND action = 'evidence_upload'").get("upload-case").actor_id,
      "pm",
    );
  });
});

test("security headers and login rate limit are applied", async (t) => {
  await withServer(t, async ({ request }) => {
    const health = await request("/api/health");
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");
    assert.equal(health.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(health.headers.get("referrer-policy"), "no-referrer");
    for (let attempt = 0; attempt < 2; attempt += 1) {
      assert.equal((await request("/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor_id: "pm", password: "wrong-password" }),
      })).status, 401);
    }
    const limited = await request("/api/auth/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ actor_id: "pm", password: "wrong-password" }),
    });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error, "rate_limited");
  }, { loginRateLimit: 2 });
});

test("valid workflow advances and illegal transitions return invalid_transition", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase, uploadDir }) => {
    createCase("valid-transition", "eng_1");
    const pm = await login("pm");
    const engineer = await login("eng_1");
    const assign = await request("/api/cases/valid-transition/assign", {
      method: "POST", headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ responsible_engineer_id: "eng_1" }),
    });
    assert.equal(assign.status, 200);
    for (const [id, phase] of [["valid-before", "before"], ["valid-after", "after"]]) {
      await insertEvidence(db, uploadDir, { id, caseId: "valid-transition", phase });
    }
    const submit = await request("/api/cases/valid-transition/submit", {
      method: "POST", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({}),
    });
    assert.equal(submit.status, 200);
    assert.equal((await submit.json()).data.status, "submitted");
    const close = await request("/api/cases/valid-transition/internal-close", {
      method: "POST", headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ cause_id: "cause-test" }),
    });
    assert.equal(close.status, 200);
    assert.equal((await close.json()).data.status, "internally_closed");

    const illegal = await request("/api/cases/valid-transition/submit", {
      method: "POST", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({}),
    });
    assert.equal(illegal.status, 409);
    assert.equal((await illegal.json()).error, "invalid_transition");
  });
});

test("handover write endpoints reject engineer and unassigned external roles, allow assigned verifier", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const engineer = await login("eng_1");
    db.prepare("UPDATE users SET ui_profile = 'engineer' WHERE id = 'partner.chang@ext.local'").run();
    const extAssigned = await login("partner.chang@ext.local");
    const extUnassigned = await login("third_party");

    const cId = "case-sec-ho-1";
    createCase(cId, "eng_1");
    db.prepare("UPDATE cases SET status = 'internally_closed' WHERE id = ?").run(cId);

    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Sec Batch", planned_date: "2026-12-30", location_ids: [] }),
    });
    assert.equal(createRes.status, 201);
    const hoId = (await createRes.json()).data.id;

    await request(`/api/handovers/${hoId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [cId] }),
    });

    // Engineer rejected on all handover management/write endpoints
    assert.equal(
      (await request("/api/handovers", { method: "POST", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({ name: "bad", planned_date: "2026-12-30", location_ids: [] }) })).status,
      403,
    );
    assert.equal(
      (await request(`/api/handovers/${hoId}`, { method: "PATCH", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({ name: "bad" }) })).status,
      403,
    );
    assert.equal(
      (await request(`/api/handovers/${hoId}`, { method: "DELETE", headers: auth(engineer) })).status,
      403,
    );
    assert.equal(
      (await request(`/api/handovers/${hoId}/cases`, { method: "POST", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({ case_ids: [cId] }) })).status,
      403,
    );
    assert.equal(
      (await request(`/api/handovers/${hoId}/complete`, { method: "POST", headers: auth(engineer, { "content-type": "application/json" }), body: JSON.stringify({ results: [] }) })).status,
      403,
    );

    // Unassigned restricted third_party rejected on /complete, /handovers/:id, and sees empty list
    assert.equal(
      (await request(`/api/handovers/${hoId}/complete`, { method: "POST", headers: auth(extUnassigned, { "content-type": "application/json" }), body: JSON.stringify({ results: [] }) })).status,
      403,
    );
    assert.equal(
      (await request(`/api/handovers/${hoId}`, { headers: auth(extUnassigned) })).status,
      403,
    );
    assert.deepEqual(
      (await (await request("/api/handovers", { headers: auth(extUnassigned) })).json()).data,
      [],
    );

    // Assign partner.chang@ext.local by display name (matches HandoverEditModal storage)
    const tpDisplay = db.prepare("SELECT display_name FROM users WHERE id = 'partner.chang@ext.local'").get().display_name;
    await request(`/api/handovers/${hoId}/assignees`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ assignee_ids: [tpDisplay] }),
    });

    const listRes = await request("/api/handovers", { headers: auth(extAssigned) });
    assert.equal(listRes.status, 200);
    const listIds = (await listRes.json()).data.map((row) => row.id);
    assert.deepEqual(listIds, [hoId]);

    const draftRes = await request(`/api/handovers/${hoId}/draft`, {
      method: "PATCH",
      headers: auth(extAssigned, { "content-type": "application/json" }),
      body: JSON.stringify({ results: [{ case_id: cId, result: "pass", note: "ok" }] }),
    });
    assert.equal(draftRes.status, 200);
  });
});
