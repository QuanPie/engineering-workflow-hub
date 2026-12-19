import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

test("feedbacks API: auth, create, mine, admin list/filter, and status/note update", async (t) => {
  await withServer(t, async ({ request, login, auth }) => {
    const anonCreate = await request("/api/feedbacks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        report_type: "系統問題",
        affected_page: "Case 清單",
        title: "anon",
        description: "should fail",
      }),
    });
    assert.equal(anonCreate.status, 401);

    const eng = await login("eng_1");
    const admin = await login("admin");

    const createRes = await request("/api/feedbacks", {
      method: "POST",
      headers: auth(eng, { "content-type": "application/json" }),
      body: JSON.stringify({
        report_type: "介面錯誤",
        affected_page: "我的任務",
        title: "篩選按鈕偏移",
        description: "手機版寬度 390px 下按鈕換行",
        screenshot_name: "shot.png",
      }),
    });
    assert.equal(createRes.status, 201, await createRes.clone().text());
    const created = (await createRes.json()).data;
    assert.equal(created.status, "open");
    assert.equal(created.created_by, "eng_1");

    const mineRes = await request("/api/feedbacks/mine", { headers: auth(eng) });
    assert.equal(mineRes.status, 200);
    const mine = (await mineRes.json()).data;
    assert.equal(mine.length, 1);
    assert.equal(mine[0].id, created.id);

    const nonAdminList = await request("/api/feedbacks", { headers: auth(eng) });
    assert.equal(nonAdminList.status, 403);

    const adminListRes = await request("/api/feedbacks?status=open", { headers: auth(admin) });
    assert.equal(adminListRes.status, 200);
    const adminBody = await adminListRes.json();
    assert.equal(adminBody.data.length, 1);
    assert.equal(adminBody.summary.open, 1);
    assert.equal(adminBody.summary.resolved, 0);

    const nonAdminPatch = await request(`/api/feedbacks/${created.id}`, {
      method: "PATCH",
      headers: auth(eng, { "content-type": "application/json" }),
      body: JSON.stringify({ status: "resolved" }),
    });
    assert.equal(nonAdminPatch.status, 403);

    const missingNotePatch = await request(`/api/feedbacks/${created.id}`, {
      method: "PATCH",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ status: "resolved" }),
    });
    assert.equal(missingNotePatch.status, 422);

    const blankReplyPatch = await request(`/api/feedbacks/${created.id}`, {
      method: "PATCH",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ admin_note: "   " }),
    });
    assert.equal(blankReplyPatch.status, 422);

    const patchRes = await request(`/api/feedbacks/${created.id}`, {
      method: "PATCH",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ status: "resolved", admin_note: "已於新版樣式修正" }),
    });
    assert.equal(patchRes.status, 200);
    const updated = (await patchRes.json()).data;
    assert.equal(updated.status, "resolved");
    assert.equal(updated.admin_note, "已於新版樣式修正");
    assert.ok(updated.resolved_at);

    const reopenNoReason = await request(`/api/feedbacks/${created.id}`, {
      method: "PATCH",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ status: "open" }),
    });
    assert.equal(reopenNoReason.status, 422);

    const afterSummary = (await (await request("/api/feedbacks", { headers: auth(admin) })).json()).summary;
    assert.equal(afterSummary.open, 0);
    assert.equal(afterSummary.resolved, 1);
  });
});
