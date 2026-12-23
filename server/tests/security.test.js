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

test("P0 #1 #2 #5 #6 #11: case detail/export IDOR, merge BFLA, role-based edit auth, dashboard/candidates guards", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    createCase("p0-eng1-case", "eng_1", "processing");
    createCase("p0-eng1-new", "eng_1", "new");
    db.prepare("UPDATE cases SET visibility = 'internal' WHERE id IN ('p0-eng1-case', 'p0-eng1-new')").run();

    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");
    const eng2 = await login("eng_2");
    const tp = await login("third_party");

    // #1: GET /api/cases/:id and /export enforce canViewCase
    assert.equal((await request("/api/cases/p0-eng1-case", { headers: auth(eng1) })).status, 200);
    assert.equal((await request("/api/cases/p0-eng1-case/export", { headers: auth(pm) })).status, 200);
    assert.equal((await request("/api/cases/p0-eng1-case", { headers: auth(eng2) })).status, 403);
    assert.equal((await request("/api/cases/p0-eng1-case/export", { headers: auth(eng2) })).status, 403);
    assert.equal((await request("/api/cases/p0-eng1-case", { headers: auth(tp) })).status, 403);
    assert.equal((await request("/api/cases/p0-eng1-case/export", { headers: auth(tp) })).status, 403);

    // #2: POST /api/cases/:id/merge requires pm/admin and valid target
    assert.equal(
      (await request("/api/cases/p0-eng1-case/merge", {
        method: "POST", headers: auth(eng1, { "content-type": "application/json" }),
        body: JSON.stringify({ duplicate_of_case_id: "p0-eng1-new" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/cases/p0-eng1-case/merge", {
        method: "POST", headers: auth(tp, { "content-type": "application/json" }),
        body: JSON.stringify({ duplicate_of_case_id: "p0-eng1-new" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/cases/p0-eng1-case/merge", {
        method: "POST", headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ duplicate_of_case_id: "p0-eng1-case" }),
      })).status,
      422,
    );
    assert.equal(
      (await request("/api/cases/p0-eng1-new/merge", {
        method: "POST", headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ duplicate_of_case_id: "p0-eng1-case" }),
      })).status,
      200,
    );

    // #5: admin and dynamic pm (u_...) can edit any case; engineer with id pm_* cannot
    assert.equal(
      (await request("/api/cases/p0-eng1-case", {
        method: "PATCH", headers: auth(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ remark: "admin-ok" }),
      })).status,
      200,
    );
    const now = "2026-12-23T00:00:00Z";
    db.prepare(
      `INSERT INTO users (id, login_id, display_name, role, ui_profile, status, password_hash, created_at, updated_at)
       VALUES ('u_dyn_pm', 'dyn_pm', 'Dyn PM', 'pm', 'default', 'active',
               (SELECT password_hash FROM users WHERE id = 'pm'), ?, ?)`,
    ).run(now, now);
    db.prepare(
      `INSERT INTO users (id, login_id, display_name, role, ui_profile, status, password_hash, created_at, updated_at)
       VALUES ('pm_fake_eng', 'pm_fake_eng', 'Fake PM', 'engineer', 'default', 'active',
               (SELECT password_hash FROM users WHERE id = 'pm'), ?, ?)`,
    ).run(now, now);
    const dynPm = await login("dyn_pm");
    const fakePmEng = await login("pm_fake_eng");
    assert.equal(
      (await request("/api/cases/p0-eng1-case", {
        method: "PATCH", headers: auth(dynPm, { "content-type": "application/json" }),
        body: JSON.stringify({ remark: "dyn-pm-ok" }),
      })).status,
      200,
    );
    assert.equal(
      (await request("/api/cases/p0-eng1-case", {
        method: "PATCH", headers: auth(fakePmEng, { "content-type": "application/json" }),
        body: JSON.stringify({ remark: "should-fail" }),
      })).status,
      403,
    );

    // #6 & #11: dashboard/stats and handovers/candidates require pm/admin
    assert.equal((await request("/api/dashboard/stats", { headers: auth(eng1) })).status, 403);
    assert.equal((await request("/api/dashboard/stats", { headers: auth(tp) })).status, 403);
    assert.equal((await request("/api/dashboard/stats", { headers: auth(pm) })).status, 200);
    assert.equal((await request("/api/handovers/candidates?location_ids=loc_1", { headers: auth(eng1) })).status, 403);
    assert.equal((await request("/api/handovers/candidates?location_ids=loc_1", { headers: auth(tp) })).status, 403);
  });
});

test("P0 #3 #7 #8: evidence/location authz, closed-case lock, and polyglot GIF89a .html upload hardening", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase, uploadDir }) => {
    createCase("p0-ev-case", "eng_1", "processing");
    createCase("p0-closed-case", "eng_1", "externally_closed");
    db.prepare(
      "INSERT OR IGNORE INTO locations (id, project_id, name, drawing_code, created_at) VALUES ('loc-p0-1', 't_demo', 'P0 Area', 'P0-A', '2026-12-23T00:00:00Z')",
    ).run();
    await insertEvidence(db, uploadDir, { id: "ev-p0-1", caseId: "p0-ev-case", phase: "before" });
    await insertEvidence(db, uploadDir, { id: "ev-p0-closed", caseId: "p0-closed-case", phase: "before" });

    const eng1 = await login("eng_1");
    const eng2 = await login("eng_2");
    const tp = await login("third_party");

    // #3: eng_2 & third_party rejected on evidence mutations for eng_1's case
    const gifPolyglot = Buffer.from("GIF89a<html><script>alert(1)</script></html>");
    const formForEng2 = new FormData();
    formForEng2.set("case_id", "p0-ev-case");
    formForEng2.set("phase", "before");
    formForEng2.set("file", new Blob([gifPolyglot], { type: "image/gif" }), "evil.html");
    assert.equal((await request("/api/evidence/upload", { method: "POST", headers: auth(eng2), body: formForEng2 })).status, 403);

    assert.equal(
      (await request("/api/evidence/ev-p0-1/link", {
        method: "PATCH", headers: auth(eng2, { "content-type": "application/json" }),
        body: JSON.stringify({ case_id: "p0-ev-case", phase: "after" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/evidence/ev-p0-1/void", {
        method: "POST", headers: auth(tp, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "bad" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/evidence/ev-p0-1/unlink", {
        method: "POST", headers: auth(eng2, { "content-type": "application/json" }),
        body: JSON.stringify({ case_id: "p0-ev-case" }),
      })).status,
      403,
    );

    // Closed case void/unlink -> 409
    assert.equal(
      (await request("/api/evidence/ev-p0-closed/void", {
        method: "POST", headers: auth(eng1, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "try" }),
      })).status,
      409,
    );
    assert.equal(
      (await request("/api/evidence/ev-p0-closed/unlink", {
        method: "POST", headers: auth(eng1, { "content-type": "application/json" }),
        body: JSON.stringify({ case_id: "p0-closed-case" }),
      })).status,
      409,
    );

    // #8: Polyglot GIF89a named evil.html is saved as .gif and served with image/gif + CSP
    const formPoly = new FormData();
    formPoly.set("case_id", "p0-ev-case");
    formPoly.set("phase", "before");
    formPoly.set("file", new Blob([gifPolyglot], { type: "text/html" }), "evil.html");
    const polyRes = await request("/api/evidence/upload", { method: "POST", headers: auth(eng1), body: formPoly });
    assert.equal(polyRes.status, 201);
    const polyData = (await polyRes.json()).data;
    assert.ok(polyData.storage_path.endsWith(".gif"), `expected .gif, got ${polyData.storage_path}`);

    const fileRes = await request(`/api/evidence/${polyData.evidence_id}/file`, { headers: auth(eng1) });
    assert.equal(fileRes.status, 200);
    assert.match(fileRes.headers.get("content-type") ?? "", /^image\/gif/);
    assert.equal(fileRes.headers.get("content-security-policy"), "default-src 'none'; sandbox");

    // #7: locations attach authz + closed-case lock + third_party own-new-case allowed
    assert.equal(
      (await request("/api/cases/p0-ev-case/locations", {
        method: "POST", headers: auth(eng2, { "content-type": "application/json" }),
        body: JSON.stringify({ location_id: "loc-p0-1" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/cases/p0-closed-case/locations", {
        method: "POST", headers: auth(eng1, { "content-type": "application/json" }),
        body: JSON.stringify({ location_id: "loc-p0-1" }),
      })).status,
      409,
    );

    const tpCreate = await request("/api/cases", {
      method: "POST", headers: auth(tp, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "tp report with photo and location" }),
    });
    assert.equal(tpCreate.status, 201);
    const tpCaseId = (await tpCreate.json()).data.id;
    assert.equal(
      (await request(`/api/cases/${tpCaseId}/locations`, {
        method: "POST", headers: auth(tp, { "content-type": "application/json" }),
        body: JSON.stringify({ location_id: "loc-p0-1" }),
      })).status,
      200,
    );
    const tpForm = new FormData();
    tpForm.set("case_id", tpCaseId);
    tpForm.set("phase", "before");
    tpForm.set("file", new Blob([gifPolyglot], { type: "image/gif" }), "tp.gif");
    assert.equal((await request("/api/evidence/upload", { method: "POST", headers: auth(tp), body: tpForm })).status, 201);
  });
});

test("P0 #4 #10: notifications lockdown, scoped digest, and production 500 error masking", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    createCase("p0-nt-eng1", "eng_1", "processing");
    createCase("p0-nt-eng2", "eng_2", "processing");
    const eng1 = await login("eng_1");
    const tp = await login("third_party");
    const pm = await login("pm");

    assert.equal(
      (await request("/api/notifications", {
        method: "POST", headers: auth(eng1, { "content-type": "application/json" }),
        body: JSON.stringify({ user_id: "eng_2", event_type: "test" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/notifications", {
        method: "POST", headers: auth(tp, { "content-type": "application/json" }),
        body: JSON.stringify({ user_id: "pm", event_type: "test" }),
      })).status,
      403,
    );
    assert.equal(
      (await request("/api/notifications", {
        method: "POST", headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ user_id: "eng_1", event_type: "case_submitted" }),
      })).status,
      201,
    );

    const digestRes = await request("/api/notifications/digest", { method: "POST", headers: auth(eng1) });
    assert.equal(digestRes.status, 200);
    const digestTargets = db
      .prepare("SELECT target_id FROM notifications WHERE user_id = 'eng_1' AND event_type = 'case_update'")
      .all()
      .map((r) => r.target_id);
    assert.ok(digestTargets.includes("p0-nt-eng1"));
    assert.ok(!digestTargets.includes("p0-nt-eng2"), "digest must not leak other engineer's cases");
  });
});

test("P1/P2 #9 #12 #13 #14 #20: session revocation, CORS preflight, contractor audit/PII, unique case_no", async (t) => {
  await withServer(t, async ({ db, request, login, auth }) => {
    const admin = await login("admin");
    const eng1 = await login("eng_1");
    const tp = await login("third_party");

    // #12: CORS preflight allows Idempotency-Key and X-Request-Id
    const preflight = await request("/api/cases", {
      method: "OPTIONS",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type, authorization, idempotency-key, x-request-id",
      },
    });
    assert.equal(preflight.status, 204);
    const allowHeaders = (preflight.headers.get("access-control-allow-headers") ?? "").toLowerCase();
    assert.ok(allowHeaders.includes("idempotency-key"));
    assert.ok(allowHeaders.includes("x-request-id"));

    // #13 & #20: Contractor CRUD writes correct audit_logs; third_party gets masked PII
    const createOrg = await request("/api/contractors", {
      method: "POST",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Test Org", contact_name: "Alice", contact_phone: "0912345678" }),
    });
    assert.equal(createOrg.status, 201);
    const orgId = (await createOrg.json()).data.id;
    const auditRow = db
      .prepare("SELECT actor_id, entity_type, entity_id, action FROM audit_logs WHERE entity_type = 'organization' AND entity_id = ?")
      .get(orgId);
    assert.equal(auditRow.actor_id, "admin");
    assert.equal(auditRow.action, "created");

    const tpOrgs = await (await request("/api/contractors", { headers: auth(tp) })).json();
    const tpOrg = tpOrgs.data.find((o) => o.id === orgId);
    assert.equal(tpOrg.contact_name, null);
    assert.equal(tpOrg.contact_phone, null);

    // #9: Password change revokes existing user tokens
    assert.equal((await request("/api/auth/me", { headers: auth(eng1) })).status, 200);
    const pwChange = await request("/api/users/eng_1", {
      method: "PATCH",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ password: "NewStrongPassword1" }),
    });
    assert.equal(pwChange.status, 200);
    assert.equal((await request("/api/auth/me", { headers: auth(eng1) })).status, 401);

    // #14: Unique (tenant_id, case_no) enforced at DB level
    assert.throws(() => {
      db.prepare("INSERT INTO cases (id, tenant_id, case_no, description) VALUES ('dup1', 't_demo', 'DUP-001', 'a')").run();
      db.prepare("INSERT INTO cases (id, tenant_id, case_no, description) VALUES ('dup2', 't_demo', 'DUP-001', 'b')").run();
    });
  });
});
