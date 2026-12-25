import assert from "node:assert/strict";
import test from "node:test";
import { insertEvidence, withServer } from "./test-helper.js";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89,
]);

test("client (third_party): hides pre-dispatch/merged/voided/internal cases and auto-shares external cases on dispatch", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase, uploadDir }) => {
    const pm = await login("pm");
    const tp = await login("third_party");

    createCase("ap-pending", "eng_1", "pending_triage");
    createCase("ap-new-ext", "eng_1", "new");
    createCase("ap-new-self", "eng_1", "new");
    createCase("ap-returned", "eng_1", "returned_triage");
    createCase("ap-merged", "eng_1", "merged");
    createCase("ap-voided", "eng_1", "voided");

    // Pre-dispatch and terminal hidden states marked shared must still be hidden from third_party.
    for (const id of ["ap-pending", "ap-returned", "ap-merged", "ap-voided"]) {
      db.prepare("UPDATE cases SET visibility = 'shared' WHERE id = ?").run(id);
      await insertEvidence(db, uploadDir, { id: `ev-${id}`, caseId: id, phase: "before" });
    }
    db.prepare("UPDATE cases SET visibility = 'internal', reporter_party_id = '甲方' WHERE id = 'ap-new-ext'").run();
    db.prepare("UPDATE cases SET visibility = 'internal', reporter_party_id = '我方' WHERE id = 'ap-new-self'").run();
    await insertEvidence(db, uploadDir, { id: "ev-ap-new-ext", caseId: "ap-new-ext", phase: "before" });
    await insertEvidence(db, uploadDir, { id: "ev-ap-new-self", caseId: "ap-new-self", phase: "before" });

    const beforeList = (await (await request("/api/cases", { headers: auth(tp) })).json()).data.map((r) => r.id);
    for (const id of ["ap-pending", "ap-new-ext", "ap-new-self", "ap-returned", "ap-merged", "ap-voided"]) {
      assert.ok(!beforeList.includes(id), `third_party must not list ${id}`);
      assert.equal((await request(`/api/cases/${id}`, { headers: auth(tp) })).status, 403, `third_party must get 403 for ${id}`);
      assert.equal((await request(`/api/evidence/ev-${id}/file`, { headers: auth(tp) })).status, 404, `third_party must get 404 for ev-${id}`);
    }

    // Dispatch external-party case -> auto-promotes visibility to 'shared' and becomes visible to third_party.
    const assignExt = await request("/api/cases/ap-new-ext/assign", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ responsible_engineer_id: "eng_1", due_date: "2026-12-31" }),
    });
    assert.equal(assignExt.status, 200);
    assert.equal((await assignExt.json()).data.visibility, "shared");
    assert.equal((await request("/api/cases/ap-new-ext", { headers: auth(tp) })).status, 200);
    assert.equal((await request("/api/evidence/ev-ap-new-ext/file", { headers: auth(tp) })).status, 200);

    // Dispatch internal self-reported case -> stays 'internal' and hidden from third_party.
    const assignSelf = await request("/api/cases/ap-new-self/assign", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ responsible_engineer_id: "eng_1", due_date: "2026-12-31" }),
    });
    assert.equal(assignSelf.status, 200);
    assert.equal((await assignSelf.json()).data.visibility, "internal");
    assert.equal((await request("/api/cases/ap-new-self", { headers: auth(tp) })).status, 403);
    assert.equal((await request("/api/evidence/ev-ap-new-self/file", { headers: auth(tp) })).status, 404);
  });
});

test("contractor: single-account isolation, allowed assignee actions, forced shared updates, and handover rule", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase, uploadDir }) => {
    const now = "2026-12-25T00:00:00Z";
    db.prepare(
      `INSERT INTO users (id, login_id, display_name, role, ui_profile, status, password_hash, created_at, updated_at)
       VALUES ('contractor_b', 'contractor_b', '乙方B', 'contractor', 'default', 'active',
               (SELECT password_hash FROM users WHERE id = 'pm'), ?, ?)`,
    ).run(now, now);

    const pm = await login("pm");
    const cA = await login("contractor_1");
    const cB = await login("contractor_b");

    // Contractors endpoint accessible to PM
    const contractorsRes = await request("/api/users/contractors", { headers: auth(pm) });
    assert.equal(contractorsRes.status, 200);
    const contractorIds = (await contractorsRes.json()).data.map((u) => u.id);
    assert.ok(contractorIds.includes("contractor_1"));
    assert.ok(contractorIds.includes("contractor_b"));

    // Contractor cannot create new cases
    const createRes = await request("/api/cases", {
      method: "POST",
      headers: auth(cA, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "should be blocked" }),
    });
    assert.equal(createRes.status, 403);

    // Pre-dispatch case assigned to contractor_1 is still hidden
    createCase("ap-con-new", "eng_1", "new");
    db.prepare("UPDATE cases SET contractor_user_id = 'contractor_1' WHERE id = 'ap-con-new'").run();
    assert.equal((await request("/api/cases/ap-con-new", { headers: auth(cA) })).status, 403);

    // Dispatched case assigned to contractor_1
    createCase("ap-con-active", "eng_1", "processing");
    await insertEvidence(db, uploadDir, { id: "ev-con-1", caseId: "ap-con-active", phase: "before" });
    const patchAssign = await request("/api/cases/ap-con-active", {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ contractor_user_id: "contractor_1" }),
    });
    assert.equal(patchAssign.status, 200);

    // Contractor A sees own active case and evidence; Contractor B does not
    assert.equal((await request("/api/cases/ap-con-active", { headers: auth(cA) })).status, 200);
    assert.equal((await request("/api/evidence/ev-con-1/file", { headers: auth(cA) })).status, 200);
    assert.equal((await request("/api/cases/ap-con-active", { headers: auth(cB) })).status, 403);
    assert.equal((await request("/api/evidence/ev-con-1/file", { headers: auth(cB) })).status, 404);

    // Contractor A cannot patch manager fields
    for (const forbiddenBody of [
      { priority: "urgent" },
      { visibility: "shared" },
      { contractor_user_id: "contractor_b" },
    ]) {
      const res = await request("/api/cases/ap-con-active", {
        method: "PATCH",
        headers: auth(cA, { "content-type": "application/json" }),
        body: JSON.stringify(forbiddenBody),
      });
      assert.equal(res.status, 403);
    }

    // Contractor A can upload evidence, add update (forced to shared), add/end blocker, update contractor_reported_at
    const form = new FormData();
    form.set("case_id", "ap-con-active");
    form.set("phase", "after");
    form.set("file", new Blob([VALID_PNG], { type: "image/png" }), "after.png");
    assert.equal((await request("/api/evidence/upload", { method: "POST", headers: auth(cA), body: form })).status, 201);

    const updRes = await request("/api/cases/ap-con-active/updates", {
      method: "POST",
      headers: auth(cA, { "content-type": "application/json" }),
      body: JSON.stringify({ body: "contractor A shared progress", visibility: "internal" }),
    });
    assert.equal(updRes.status, 201);
    assert.equal((await updRes.json()).data.visibility, "shared");

    const blkRes = await request("/api/cases/ap-con-active/blockers", {
      method: "POST",
      headers: auth(cA, { "content-type": "application/json" }),
      body: JSON.stringify({ reason_category: "材料", expected_resume_date: "2026-12-30" }),
    });
    assert.equal(blkRes.status, 201);
    const blkId = (await blkRes.json()).data.id;
    assert.equal(
      (await request(`/api/cases/ap-con-active/blockers/${blkId}/end`, { method: "POST", headers: auth(cA) })).status,
      200,
    );

    assert.equal(
      (await request("/api/cases/ap-con-active", {
        method: "PATCH",
        headers: auth(cA, { "content-type": "application/json" }),
        body: JSON.stringify({ contractor_reported_at: "2026-12-25T10:00:00Z" }),
      })).status,
      200,
    );

    // Handover Rule: reassign contractor_user_id from A -> B
    const handoverRes = await request("/api/cases/ap-con-active", {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ contractor_user_id: "contractor_b" }),
    });
    assert.equal(handoverRes.status, 200);

    // A immediately loses access
    const listA = (await (await request("/api/cases", { headers: auth(cA) })).json()).data.map((r) => r.id);
    assert.ok(!listA.includes("ap-con-active"));
    assert.equal((await request("/api/cases/ap-con-active", { headers: auth(cA) })).status, 403);
    assert.equal((await request("/api/evidence/ev-con-1/file", { headers: auth(cA) })).status, 404);

    // B immediately gains access to case and A's shared progress update
    const listB = (await (await request("/api/cases", { headers: auth(cB) })).json()).data.map((r) => r.id);
    assert.ok(listB.includes("ap-con-active"));
    const detailB = (await (await request("/api/cases/ap-con-active", { headers: auth(cB) })).json()).data;
    assert.ok(detailB.updates.some((u) => u.body === "contractor A shared progress"));
  });
});

test("SQL-filtered internal notes: hidden from client and contractor, visible to pm and engineer", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase }) => {
    const pm = await login("pm");
    const eng1 = await login("eng_1");
    const tp = await login("third_party");
    const con = await login("contractor_1");

    createCase("ap-notes", "eng_1", "processing");
    await request("/api/cases/ap-notes", {
      method: "PATCH",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ visibility: "shared", contractor_user_id: "contractor_1" }),
    });

    await request("/api/cases/ap-notes/updates", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ body: "SECRET INTERNAL NOTE", visibility: "internal" }),
    });
    await request("/api/cases/ap-notes/updates", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ body: "PUBLIC SHARED NOTE", visibility: "shared" }),
    });

    for (const [label, token] of [["pm", pm], ["eng_1", eng1]]) {
      const detail = (await (await request("/api/cases/ap-notes", { headers: auth(token) })).json()).data;
      assert.ok(detail.updates.some((u) => u.body === "SECRET INTERNAL NOTE"), `${label} must see internal note`);
      assert.ok(detail.timeline.some((i) => i.label.includes("SECRET INTERNAL NOTE")), `${label} timeline must include internal note`);
    }

    for (const [label, token] of [["third_party", tp], ["contractor_1", con]]) {
      const detail = (await (await request("/api/cases/ap-notes", { headers: auth(token) })).json()).data;
      assert.ok(!detail.updates.some((u) => u.body === "SECRET INTERNAL NOTE"), `${label} must not see internal note`);
      assert.ok(!detail.timeline.some((i) => i.label.includes("SECRET INTERNAL NOTE")), `${label} timeline must not include internal note`);
      assert.ok(detail.updates.some((u) => u.body === "PUBLIC SHARED NOTE"), `${label} must see shared note`);
    }
  });
});

test("engineer: can view and edit cases they reported even after reassignment to another engineer", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase }) => {
    const pm = await login("pm");
    const eng2 = await login("eng_2");

    createCase("ap-pm-eng1", "eng_1", "processing");
    assert.equal((await request("/api/cases/ap-pm-eng1", { headers: auth(eng2) })).status, 403);

    const created = await request("/api/cases", {
      method: "POST",
      headers: auth(eng2, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "reported by eng_2" }),
    });
    assert.equal(created.status, 201);
    const caseId = (await created.json()).data.id;

    // PM assigns case to eng_1; eng_2 (reporter) retains view & edit access.
    assert.equal(
      (await request(`/api/cases/${caseId}/assign`, {
        method: "POST",
        headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ responsible_engineer_id: "eng_1", due_date: "2026-12-31" }),
      })).status,
      200,
    );
    assert.equal((await request(`/api/cases/${caseId}`, { headers: auth(eng2) })).status, 200);
    assert.equal(
      (await request(`/api/cases/${caseId}`, {
        method: "PATCH",
        headers: auth(eng2, { "content-type": "application/json" }),
        body: JSON.stringify({ remark: "reporter note" }),
      })).status,
      200,
    );
  });
});

test("tab=returned includes both returned_triage cases and processing cases returned for rework", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const pm = await login("pm");
    const eng1 = await login("eng_1");

    const created = await request("/api/cases", {
      method: "POST",
      headers: auth(eng1, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "needs more info" }),
    });
    assert.equal(created.status, 201);
    const triageCaseId = (await created.json()).data.id;

    const rej = await request(`/api/cases/${triageCaseId}/reject`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ action: "return", reason: "補件" }),
    });
    assert.equal(rej.status, 200);

    createCase("ap-rework-1", "eng_1", "processing");
    db.prepare(
      "INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, reason, decided_by, decided_at, created_at, updated_at) VALUES (?, ?, 'return', 'internal_verify', 'quality', 'rework', 'pm', '2026-12-01 10:00:00', '2026-12-01 10:00:00', '2026-12-01 10:00:00')",
    ).run("dec_ap_rework_1", "ap-rework-1");

    const res = await request("/api/cases?tab=returned", { headers: auth(eng1) });
    assert.equal(res.status, 200);
    const ids = (await res.json()).data.map((c) => c.id);
    assert.ok(ids.includes(triageCaseId), "returned_triage case must appear in tab=returned");
    assert.ok(ids.includes("ap-rework-1"), "rework processing case must appear in tab=returned");
  });
});
