import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

test("F-13: POST /api/cases replays identical Idempotency-Key without creating duplicate rows", async (t) => {
  await withServer(t, async ({ db, request, login, auth }) => {
    const pm = await login("pm");
    const payload = {
      description: "Idempotency test defect",
      category: "MEP",
      priority: "一般",
    };

    const res1 = await request("/api/cases", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json", "idempotency-key": "idem-case-1" }),
      body: JSON.stringify(payload),
    });
    assert.equal(res1.status, 201);
    const body1 = await res1.json();

    const res2 = await request("/api/cases", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json", "idempotency-key": "idem-case-1" }),
      body: JSON.stringify(payload),
    });
    assert.equal(res2.status, 201);
    assert.equal(res2.headers.get("x-idempotency-replayed"), "true");
    const body2 = await res2.json();
    assert.equal(body2.data.id, body1.data.id);

    const count = db.prepare("SELECT COUNT(*) AS n FROM cases WHERE description = ?").get("Idempotency test defect");
    assert.equal(count.n, 1);
  });
});

test("F-13: reusing Idempotency-Key with different body returns 409, while different actor succeeds", async (t) => {
  await withServer(t, async ({ request, login, auth }) => {
    const pm = await login("pm");
    const admin = await login("admin");

    const r1 = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json", "idempotency-key": "idem-ho-1" }),
      body: JSON.stringify({ name: "Batch A", planned_date: "2026-12-25", location_ids: [] }),
    });
    assert.equal(r1.status, 201);

    const r2 = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json", "idempotency-key": "idem-ho-1" }),
      body: JSON.stringify({ name: "Batch B", planned_date: "2026-12-25", location_ids: [] }),
    });
    assert.equal(r2.status, 409);

    const r3 = await request("/api/handovers", {
      method: "POST",
      headers: auth(admin, { "content-type": "application/json", "idempotency-key": "idem-ho-1" }),
      body: JSON.stringify({ name: "Batch Admin", planned_date: "2026-12-25", location_ids: [] }),
    });
    assert.equal(r3.status, 201);
  });
});

test("F-13: failed 422 validation is not cached and can be retried with same Idempotency-Key", async (t) => {
  await withServer(t, async ({ request, login, auth }) => {
    const pm = await login("pm");

    const bad = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json", "idempotency-key": "idem-retry-1" }),
      body: JSON.stringify({ name: "   ", planned_date: "2026-12-25", location_ids: [] }),
    });
    assert.equal(bad.status, 422);

    const good = await request("/api/handovers", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json", "idempotency-key": "idem-retry-1" }),
      body: JSON.stringify({ name: "Valid Batch", planned_date: "2026-12-25", location_ids: [] }),
    });
    assert.equal(good.status, 201);
  });
});
