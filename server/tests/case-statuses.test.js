import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";
import {
  CLOSED_STATUSES,
  OPEN_STATUSES,
  OVERDUE_ELIGIBLE_STATUSES,
  isInternalSelfCloseCase,
} from "../src/lib/caseStatuses.ts";
import { isOverdueCase } from "../src/lib/activity.ts";
import { updateCaseStatus } from "../src/services/caseStatus.ts";

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89,
]);

test("F-08: status constants and isOverdueCase follow single-source Option A rules", () => {
  assert.deepEqual([...CLOSED_STATUSES], ["externally_closed", "merged", "voided"]);
  assert.ok(OPEN_STATUSES.includes("returned_triage"));
  assert.deepEqual([...OVERDUE_ELIGIBLE_STATUSES], ["new", "processing"]);

  const today = "2026-12-20";
  assert.equal(isOverdueCase({ status: "new", due_date: "2026-12-19" }, today), true);
  assert.equal(isOverdueCase({ status: "processing", due_date: "2026-12-19" }, today), true);
  assert.equal(isOverdueCase({ status: "processing", due_date: "2026-12-20" }, today), false);

  for (const status of [
    "submitted",
    "internally_closed",
    "returned_triage",
    "pending_triage",
    "externally_closed",
    "merged",
    "voided",
  ]) {
    assert.equal(
      isOverdueCase({ status, due_date: "2020-01-01" }, today),
      false,
      `status=${status} must not be overdue`,
    );
  }
});

test("F-08: API cases tabs, dashboard stats, and evidence upload lock use unified statuses", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const statuses = [
      "new",
      "processing",
      "submitted",
      "internally_closed",
      "returned_triage",
      "voided",
      "merged",
      "externally_closed",
    ];
    for (const st of statuses) {
      const id = `f08-${st}`;
      createCase(id, "eng_1", st);
      db.prepare("UPDATE cases SET due_date = '2020-01-01' WHERE id = ?").run(id);
    }

    const overdueRes = await request("/api/cases?tab=overdue", { headers: auth(pm) });
    assert.equal(overdueRes.status, 200);
    const overdueIds = (await overdueRes.json()).data
      .map((c) => c.id)
      .filter((id) => id.startsWith("f08-"))
      .sort();
    assert.deepEqual(overdueIds, ["f08-new", "f08-processing"]);

    const openRes = await request("/api/cases?tab=open", { headers: auth(pm) });
    assert.equal(openRes.status, 200);
    const openIds = (await openRes.json()).data
      .map((c) => c.id)
      .filter((id) => id.startsWith("f08-"))
      .sort();
    assert.deepEqual(openIds, [
      "f08-internally_closed",
      "f08-new",
      "f08-processing",
      "f08-returned_triage",
      "f08-submitted",
    ]);

    const statsRes = await request("/api/dashboard/stats", { headers: auth(pm) });
    assert.equal(statsRes.status, 200);
    const stats = (await statsRes.json()).data;
    assert.ok((stats.open.by_status.returned_triage ?? 0) >= 1, "dashboard open.by_status must include returned_triage");
    const dashOverdueIds = stats.lists.overdue
      .map((c) => c.id)
      .filter((id) => id.startsWith("f08-"))
      .sort();
    assert.deepEqual(dashOverdueIds, ["f08-new", "f08-processing"]);

    const form = new FormData();
    form.append("case_id", "f08-voided");
    form.append("phase", "before");
    form.append("file", new Blob([VALID_PNG], { type: "image/png" }), "test.png");
    const uploadRes = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(pm),
      body: form,
    });
    assert.equal(uploadRes.status, 409);
    const uploadBody = await uploadRes.json();
    assert.equal(uploadBody.error, "case_locked");
  });
});

test("F-08: write-side guards reject invalid statuses at API, service, and DB layers", async (t) => {
  assert.throws(
    () => updateCaseStatus("nonexistent", "rejected", "pm"),
    /Invalid case status/,
  );

  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    createCase("f08-guard-valid", "eng_1", "new");

    const badStatusRes = await request("/api/cases", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "bad status", status: "rejected" }),
    });
    assert.equal(badStatusRes.status, 422);
    assert.equal((await badStatusRes.json()).error, "validation_failed");

    const bypassRes = await request("/api/cases", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "bypass status", status: "externally_closed" }),
    });
    assert.equal(bypassRes.status, 422);
    assert.equal((await bypassRes.json()).error, "validation_failed");

    const okRes = await request("/api/cases", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "valid status", status: "new" }),
    });
    assert.equal(okRes.status, 201);

    assert.throws(() => {
      db.prepare(
        `INSERT INTO cases (id, tenant_id, case_no, description, status, responsible_engineer_id, entered_by)
         VALUES ('f08-db-bad', 't_demo', 'f08-db-bad', 'bad db insert', 'rejected', 'eng_1', 'pm')`,
      ).run();
    }, /CHECK constraint|invalid cases\.status/i);

    assert.throws(() => {
      db.prepare("UPDATE cases SET status = 'rejected' WHERE id = 'f08-guard-valid'").run();
    }, /CHECK constraint|invalid cases\.status/i);
  });
});

test("F-08: internal self-close is excluded from open.total until manually added to a handover batch", async (t) => {
  const selfSet = new Set(["party_self"]);
  assert.equal(isInternalSelfCloseCase({ status: "internally_closed", reporter_party_id: "我方" }, selfSet, false), true);
  assert.equal(isInternalSelfCloseCase({ status: "internally_closed", reporter_party_id: "我方" }, selfSet, true), false);
  assert.equal(isInternalSelfCloseCase({ status: "internally_closed", reporter_party_id: "甲方" }, selfSet, false), false);

  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const selfId = "f08-self-close-1";
    createCase(selfId, "eng_1", "internally_closed");
    db.prepare("UPDATE cases SET reporter_party_id = '我方' WHERE id = ?").run(selfId);

    const beforeStats = (await (await request("/api/dashboard/stats", { headers: auth(pm) })).json()).data;
    const beforeOpen = beforeStats.open.total;

    const createHoRes = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "臨時點交批次", planned_date: "2026-12-30" }),
    });
    assert.equal(createHoRes.status, 201);
    const hoId = (await createHoRes.json()).data.id;

    const addCaseRes = await request(`/api/handovers/${hoId}/cases`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ case_ids: [selfId] }),
    });
    assert.equal(addCaseRes.status, 200);

    const afterStats = (await (await request("/api/dashboard/stats", { headers: auth(pm) })).json()).data;
    assert.equal(afterStats.open.total, beforeOpen + 1);
  });
});
