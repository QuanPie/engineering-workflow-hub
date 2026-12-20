import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

test("handover add-case guard rejects externally_closed and duplicate cases", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const closedId = "case-closed-1";
    const openId = "case-open-1";
    createCase(closedId, "eng_1");
    createCase(openId, "eng_1");
    db.prepare("UPDATE cases SET status = 'externally_closed' WHERE id = ?").run(closedId);

    db.prepare("INSERT OR IGNORE INTO locations (id, project_id, name, drawing_code, created_at) VALUES ('loc-test-1', 'proj-1', 'Test Area', 'DWG-01', '2026-12-17T00:00:00Z')").run();
    const locIds = ["loc-test-1"];
    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Batch Test", planned_date: "2026-12-20", location_ids: locIds }),
    });
    assert.equal(createRes.status, 201);
    const handoverId = (await createRes.json()).data.id;

    const closedAdd = await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [closedId] }),
    });
    assert.equal(closedAdd.status, 200);
    const closedBody = await closedAdd.json();
    assert.ok(closedBody.data.rejected.length > 0, "externally_closed case should be in rejected");

    const okAdd = await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [openId] }),
    });
    assert.equal(okAdd.status, 200);
    const okBody = await okAdd.json();
    assert.equal(okBody.data.added, 1);

    const dupAdd = await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [openId] }),
    });
    assert.equal(dupAdd.status, 200);
    const dupBody = await dupAdd.json();
    assert.ok(dupBody.data.rejected.length > 0, "duplicate case in same handover should be in rejected");
  });
});

test("handover result registration updates case status atomically (pass/fail)", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const passCaseId = "case-pass-1";
    const failCaseId = "case-fail-1";
    createCase(passCaseId, "eng_1");
    createCase(failCaseId, "eng_1");
    db.prepare("UPDATE cases SET status = 'internally_closed' WHERE id IN (?, ?)").run(passCaseId, failCaseId);

    db.prepare("INSERT OR IGNORE INTO locations (id, project_id, name, drawing_code, created_at) VALUES ('loc-test-1', 'proj-1', 'Test Area', 'DWG-01', '2026-12-17T00:00:00Z')").run();
    const locIds = ["loc-test-1"];
    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Batch Result Test", planned_date: "2026-12-21", location_ids: locIds }),
    });
    assert.equal(createRes.status, 201);
    const handoverId = (await createRes.json()).data.id;

    for (const cid of [passCaseId, failCaseId]) {
      const addRes = await request(`/api/handovers/${handoverId}/cases`, {
        method: "POST",
        headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ case_ids: [cid] }),
      });
      assert.equal(addRes.status, 200);
    }

    db.prepare("INSERT OR IGNORE INTO project_contacts (id, project_id, title, can_sign_handover, created_at) VALUES ('contact-signer-1', 'proj-1', 'Owner', 1, '2026-12-17T00:00:00Z')").run();

    const res = await request(`/api/handovers/${handoverId}/result`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({
        signer_contact_id: "contact-signer-1",
        handover_date: "2026-12-21",
        results: [
          { case_id: passCaseId, result: "pass", note: "verified ok" },
          { case_id: failCaseId, result: "fail", rework_reason: "rework", note: "needs rework" },
        ],
      }),
    });
    assert.equal(res.status, 200, await res.clone().text());
    const passRow = db.prepare("SELECT status FROM cases WHERE id = ?").get(passCaseId);
    assert.equal(passRow.status, "externally_closed");
    const failRow = db.prepare("SELECT status FROM cases WHERE id = ?").get(failCaseId);
    assert.equal(failRow.status, "processing");
  });
});

test("handover can be created without location_ids", async (t) => {
  await withServer(t, async ({ request, login, auth }) => {
    const pm = await login("pm");
    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "No Area Batch", planned_date: "2026-12-22", location_ids: [] }),
    });
    assert.equal(createRes.status, 201);
    const body = await createRes.json();
    assert.deepEqual(body.data.location_ids, []);
    assert.equal(body.data.case_count, 0);

    const detailRes = await request(`/api/handovers/${body.data.id}`, {
      headers: auth(pm),
    });
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.deepEqual(detail.data.locations, []);
  });
});

test("handover location edit enforces case guard, lock conflict, and soft-remove transfer", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    db.prepare("INSERT OR IGNORE INTO locations (id, project_id, name, drawing_code, created_at) VALUES ('loc-edit-a', 'proj-1', 'Area A', 'DWG-A', '2026-12-17T00:00:00Z')").run();
    db.prepare("INSERT OR IGNORE INTO locations (id, project_id, name, drawing_code, created_at) VALUES ('loc-edit-b', 'proj-1', 'Area B', 'DWG-B', '2026-12-17T00:00:00Z')").run();

    const caseA = "case-loc-a-1";
    createCase(caseA, "eng_1");
    db.prepare("INSERT INTO case_locations (case_id, location_id, is_primary) VALUES (?, 'loc-edit-a', 1)").run(caseA);

    const b1Res = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Batch 1", planned_date: "2026-12-23", location_ids: [] }),
    });
    assert.equal(b1Res.status, 201);
    const b1 = (await b1Res.json()).data.id;

    // Add case + its location atomically
    const addRes = await request(`/api/handovers/${b1}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [caseA], add_location_ids: ["loc-edit-a"] }),
    });
    assert.equal(addRes.status, 200);
    const addBody = await addRes.json();
    assert.equal(addBody.data.added, 1);
    assert.deepEqual(addBody.data.added_locations, ["loc-edit-a"]);

    // Removing loc-edit-a while caseA is in b1 must be blocked (409)
    const blockedRemove = await request(`/api/handovers/${b1}`, {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ location_ids: [] }),
    });
    assert.equal(blockedRemove.status, 409);

    // Create Batch 2 with loc-edit-b (empty)
    const b2Res = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Batch 2", planned_date: "2026-12-24", location_ids: ["loc-edit-b"] }),
    });
    assert.equal(b2Res.status, 201);
    const b2 = (await b2Res.json()).data.id;

    // Adding loc-edit-b to b1 without transfer approval -> 409 location_locked
    const conflictRes = await request(`/api/handovers/${b1}`, {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ location_ids: ["loc-edit-a", "loc-edit-b"] }),
    });
    assert.equal(conflictRes.status, 409);

    // With transfer_location_ids -> succeeds and soft-removes loc-edit-b from b2
    const transferRes = await request(`/api/handovers/${b1}`, {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({
        location_ids: ["loc-edit-a", "loc-edit-b"],
        transfer_location_ids: ["loc-edit-b"],
      }),
    });
    assert.equal(transferRes.status, 200);
    const b2Loc = db.prepare("SELECT removed_at FROM handover_locations WHERE handover_id = ? AND location_id = 'loc-edit-b'").get(b2);
    assert.ok(b2Loc.removed_at, "source handover location should be soft-removed");
  });
});

test("F-10 characterization: draft save, null reset, and complete merges draft + overrides", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const c1 = "case-char-1";
    const c2 = "case-char-2";
    createCase(c1, "eng_1");
    createCase(c2, "eng_1");
    db.prepare("UPDATE cases SET status = 'internally_closed', internally_closed_at = '2026-12-10T00:00:00Z' WHERE id IN (?, ?)").run(c1, c2);
    db.prepare("INSERT OR IGNORE INTO project_contacts (id, project_id, title, can_sign_handover, created_at) VALUES ('contact-char-1', 'proj-1', 'Owner', 1, '2026-12-10T00:00:00Z')").run();

    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Char Batch", planned_date: "2026-12-20", location_ids: [] }),
    });
    assert.equal(createRes.status, 201);
    const handoverId = (await createRes.json()).data.id;

    const addRes = await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [c1, c2] }),
    });
    assert.equal(addRes.status, 200);

    // Draft save c1=pass, c2=fail
    const draft1 = await request(`/api/handovers/${handoverId}/draft`, {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({
        results: [
          { case_id: c1, result: "pass", note: "draft ok" },
          { case_id: c2, result: "fail", rework_reason: "rework", note: "draft fail" },
        ],
      }),
    });
    assert.equal(draft1.status, 200);
    const hAfterDraft = db.prepare("SELECT status FROM handovers WHERE id = ?").get(handoverId);
    assert.equal(hAfterDraft.status, "planned");

    // Draft reset c2=null
    const draftReset = await request(`/api/handovers/${handoverId}/draft`, {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ results: [{ case_id: c2, result: null }] }),
    });
    assert.equal(draftReset.status, 200);
    const draftAudit = db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id = ? AND action = 'handover_draft_saved'").get(c2);
    assert.ok(draftAudit.n >= 2);

    // Complete merges c1 from draft and c2 from payload override, with omitted signer resolved automatically
    const completeRes = await request(`/api/handovers/${handoverId}/complete`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({
        handover_date: "2026-12-21",
        results: [{ case_id: c2, result: "fail", rework_reason: "rework", note: "final fail" }],
      }),
    });
    assert.equal(completeRes.status, 200, await completeRes.clone().text());
    const completeBody = await completeRes.json();
    assert.equal(completeBody.data.completed, true);

    assert.equal(db.prepare("SELECT status FROM cases WHERE id = ?").get(c1).status, "externally_closed");
    assert.equal(db.prepare("SELECT status FROM cases WHERE id = ?").get(c2).status, "processing");
    const hDone = db.prepare("SELECT status, handover_date, signer_contact_id, completed_by FROM handovers WHERE id = ?").get(handoverId);
    assert.equal(hDone.status, "completed");
    assert.equal(hDone.handover_date, "2026-12-21");
    assert.ok(hDone.signer_contact_id);
    assert.ok(hDone.completed_by);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM case_decisions WHERE handover_case_id = ?").get(handoverId).n, 2);
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM case_status_history WHERE case_id = ? AND to_status = 'externally_closed'").get(c1).n >= 1);
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id = ? AND action = 'complete_handover'").get(handoverId).n >= 1);
  });
});

test("F-10 characterization: partial result keeps handover planned until all internally_closed cases are decided", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const c1 = "case-part-1";
    const c2 = "case-part-2";
    createCase(c1, "eng_1");
    createCase(c2, "eng_1");
    db.prepare("UPDATE cases SET status = 'internally_closed' WHERE id IN (?, ?)").run(c1, c2);
    db.prepare("INSERT OR IGNORE INTO project_contacts (id, project_id, title, can_sign_handover, created_at) VALUES ('contact-part-1', 'proj-1', 'Owner', 1, '2026-12-10T00:00:00Z')").run();

    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Partial Batch", planned_date: "2026-12-21", location_ids: [] }),
    });
    const handoverId = (await createRes.json()).data.id;
    await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [c1, c2] }),
    });

    const res1 = await request(`/api/handovers/${handoverId}/result`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({
        signer_contact_id: "contact-part-1",
        handover_date: "2026-12-21",
        results: [{ case_id: c1, result: "pass", note: "part 1" }],
      }),
    });
    assert.equal(res1.status, 200);
    assert.equal((await res1.json()).data.completed, false);
    assert.equal(db.prepare("SELECT status FROM handovers WHERE id = ?").get(handoverId).status, "planned");

    const res2 = await request(`/api/handovers/${handoverId}/result`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({
        signer_contact_id: "contact-part-1",
        handover_date: "2026-12-21",
        results: [{ case_id: c2, result: "pass", note: "part 2" }],
      }),
    });
    assert.equal(res2.status, 200);
    assert.equal((await res2.json()).data.completed, true);
    assert.equal(db.prepare("SELECT status FROM handovers WHERE id = ?").get(handoverId).status, "completed");
  });
});

test("F-11: admin-only controlled correction reverts completed handover case to internally_closed", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const eng = await login("eng_1");
    const admin = await login("admin");
    const caseId = "case-corr-1";
    createCase(caseId, "eng_1");
    db.prepare("UPDATE cases SET status = 'internally_closed', internally_closed_at = '2026-12-10T00:00:00Z' WHERE id = ?").run(caseId);
    db.prepare("INSERT OR IGNORE INTO project_contacts (id, project_id, title, can_sign_handover, created_at) VALUES ('contact-corr-1', 'proj-1', 'Owner', 1, '2026-12-10T00:00:00Z')").run();

    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Corr Batch", planned_date: "2026-12-12", location_ids: [] }),
    });
    const handoverId = (await createRes.json()).data.id;
    await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [caseId] }),
    });

    // 409 on planned handover
    const plannedRes = await request(`/api/handovers/${handoverId}/cases/${caseId}/correct`, {
      method: "POST",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ reason: "too early" }),
    });
    assert.equal(plannedRes.status, 409);

    // Complete handover
    const completeRes = await request(`/api/handovers/${handoverId}/complete`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ signer_contact_id: "contact-corr-1", handover_date: "2026-12-12", results: [{ case_id: caseId, result: "pass" }] }),
    });
    assert.equal(completeRes.status, 200);

    // 403 for pm and engineer
    assert.equal(
      (await request(`/api/handovers/${handoverId}/cases/${caseId}/correct`, {
        method: "POST",
        headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "pm attempt" }),
      })).status,
      403,
    );
    assert.equal(
      (await request(`/api/handovers/${handoverId}/cases/${caseId}/correct`, {
        method: "POST",
        headers: auth(eng, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "eng attempt" }),
      })).status,
      403,
    );

    // 422 for blank reason
    assert.equal(
      (await request(`/api/handovers/${handoverId}/cases/${caseId}/correct`, {
        method: "POST",
        headers: auth(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ reason: "   " }),
      })).status,
      422,
    );

    // 200 for admin with valid reason
    const okRes = await request(`/api/handovers/${handoverId}/cases/${caseId}/correct`, {
      method: "POST",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ reason: "現場複驗發現滲水，退回重新點交" }),
    });
    assert.equal(okRes.status, 200);

    const caseRow = db.prepare("SELECT status, externally_closed_at FROM cases WHERE id = ?").get(caseId);
    assert.equal(caseRow.status, "internally_closed");
    assert.equal(caseRow.externally_closed_at, null);

    const decisions = db.prepare("SELECT decision, source, reason FROM case_decisions WHERE case_id = ? ORDER BY created_at ASC").all(caseId);
    assert.equal(decisions.length, 2);
    assert.equal(decisions[0].decision, "external_close");
    assert.equal(decisions[1].decision, "correction");
    assert.equal(decisions[1].source, "external_handover_correction");

    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id = ? AND action = 'handover_correction'").get(caseId).n >= 1);
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id = ? AND action = 'correct_handover_case'").get(handoverId).n >= 1);

    // Reverted case can be added to a new planned batch
    const b2Res = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Re-handover Batch", planned_date: "2026-12-25", location_ids: [] }),
    });
    const b2Id = (await b2Res.json()).data.id;
    const reAddRes = await request(`/api/handovers/${b2Id}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [caseId] }),
    });
    assert.equal(reAddRes.status, 200);
    assert.equal((await reAddRes.json()).data.added, 1);
  });
});

test("F-12: external_wait_stats aligns to handover_date while externally_closed_at keeps registration time", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const caseId = "case-wait-1";
    createCase(caseId, "eng_1");
    db.prepare("UPDATE cases SET status = 'internally_closed', internally_closed_at = '2026-12-10T00:00:00Z' WHERE id = ?").run(caseId);
    db.prepare("INSERT OR IGNORE INTO project_contacts (id, project_id, title, can_sign_handover, created_at) VALUES ('contact-wait-1', 'proj-1', 'Owner', 1, '2026-12-10T00:00:00Z')").run();

    const createRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Wait Stats Batch", planned_date: "2026-12-12", location_ids: [] }),
    });
    const handoverId = (await createRes.json()).data.id;
    await request(`/api/handovers/${handoverId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [caseId] }),
    });

    const completeRes = await request(`/api/handovers/${handoverId}/complete`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ signer_contact_id: "contact-wait-1", handover_date: "2026-12-12", results: [{ case_id: caseId, result: "pass" }] }),
    });
    assert.equal(completeRes.status, 200);

    const detailRes = await request(`/api/cases/${caseId}`, { headers: auth(pm) });
    assert.equal(detailRes.status, 200);
    const detail = (await detailRes.json()).data;
    assert.equal(detail.external_handover_date, "2026-12-12");
    assert.ok(detail.externally_closed_at, "externally_closed_at should still record registration timestamp");

    const statsRes = await request("/api/dashboard/stats", { headers: auth(pm) });
    assert.equal(statsRes.status, 200);
    const stats = (await statsRes.json()).data;
    assert.equal(stats.external_wait_stats.sample_count, 1);
    assert.equal(stats.external_wait_stats.avg_days, 2);
    assert.equal(stats.external_wait_stats.max_days, 2);
  });
});
