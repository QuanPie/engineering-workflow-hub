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
