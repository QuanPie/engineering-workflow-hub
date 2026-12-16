import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

test("GET /api/cases supports limit/page pagination and total count", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase }) => {
    const pm = await login("pm");
    createCase("case-pg-1", "eng_1");
    createCase("case-pg-2", "eng_1");
    createCase("case-pg-3", "eng_1");

    const p1Res = await request("/api/cases?limit=2&page=1", { headers: auth(pm) });
    assert.equal(p1Res.status, 200);
    const p1 = await p1Res.json();
    assert.equal(p1.data.length, 2);
    assert.equal(p1.count, 2);
    assert.ok(p1.total >= 3);
    assert.equal(p1.limit, 2);
    assert.equal(p1.offset, 0);

    const p2Res = await request("/api/cases?limit=2&page=2", { headers: auth(pm) });
    assert.equal(p2Res.status, 200);
    const p2 = await p2Res.json();
    assert.ok(p2.data.length >= 1);
    assert.equal(p2.offset, 2);

    const p1Ids = new Set(p1.data.map((c) => c.id));
    for (const row of p2.data) {
      assert.ok(!p1Ids.has(row.id), "page 2 should not overlap with page 1");
    }
  });
});
