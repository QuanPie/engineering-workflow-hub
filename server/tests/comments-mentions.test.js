import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

const JSON_HDR = { "content-type": "application/json" };

test("comments: SQL filters internal notes from external roles and forces external POST visibility to public", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const pm = await login("pm");
    const eng1 = await login("eng_1");
    const client = await login("third_party");
    const contractor = await login("contractor_1");

    createCase("cmt-case-1", "eng_1", "processing");
    db.prepare("UPDATE cases SET visibility = 'shared', contractor_user_id = 'contractor_1' WHERE id = ?").run("cmt-case-1");

    const pubRes = await request("/api/cases/cmt-case-1/comments", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({ body: "Public update note", visibility: "public" }),
    });
    assert.equal(pubRes.status, 201);

    const intRes = await request("/api/cases/cmt-case-1/comments", {
      method: "POST",
      headers: auth(eng1, JSON_HDR),
      body: JSON.stringify({ body: "Secret internal margin note", visibility: "internal" }),
    });
    assert.equal(intRes.status, 201);

    // PM and internal engineer see both
    const pmList = (await (await request("/api/cases/cmt-case-1/comments", { headers: auth(pm) })).json()).data;
    assert.equal(pmList.length, 2);

    const engList = (await (await request("/api/cases/cmt-case-1/comments", { headers: auth(eng1) })).json()).data;
    assert.equal(engList.length, 2);

    // Client and contractor see ONLY public comments
    const clientList = (await (await request("/api/cases/cmt-case-1/comments", { headers: auth(client) })).json()).data;
    assert.equal(clientList.length, 1);
    assert.equal(clientList[0].body, "Public update note");

    const contractorList = (await (await request("/api/cases/cmt-case-1/comments", { headers: auth(contractor) })).json()).data;
    assert.equal(contractorList.length, 1);
    assert.equal(contractorList[0].visibility, "public");

    // External role attempting visibility: "internal" is forced to "public"
    const forcedRes = await request("/api/cases/cmt-case-1/comments", {
      method: "POST",
      headers: auth(contractor, JSON_HDR),
      body: JSON.stringify({ body: "Contractor reply", visibility: "internal" }),
    });
    assert.equal(forcedRes.status, 201);
    const forcedData = (await forcedRes.json()).data;
    assert.equal(forcedData.visibility, "public");

    const clientForcedRes = await request("/api/cases/cmt-case-1/comments", {
      method: "POST",
      headers: auth(client, JSON_HDR),
      body: JSON.stringify({ body: "Client reply", visibility: "internal" }),
    });
    assert.equal(clientForcedRes.status, 201);
    assert.equal((await clientForcedRes.json()).data.visibility, "public");
  });
});

test("comments: mention candidates obey accessPolicy, reject unauthorized mentions, and notify only mentioned users", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const pm = await login("pm");
    createCase("cmt-case-2", "eng_1", "processing");

    const internalCandRes = await request("/api/cases/cmt-case-2/mention-candidates?visibility=internal", {
      headers: auth(pm),
    });
    assert.equal(internalCandRes.status, 200);
    const internalIds = (await internalCandRes.json()).data.map((u) => u.id);
    assert.ok(internalIds.includes("eng_1"));
    assert.ok(internalIds.includes("eng_3"));
    assert.ok(!internalIds.includes("third_party"));
    assert.ok(!internalIds.includes("contractor_1"));

    const pubCandRes = await request("/api/cases/cmt-case-2/mention-candidates?visibility=public", {
      headers: auth(pm),
    });
    assert.equal(pubCandRes.status, 200);
    const pubIds = (await pubCandRes.json()).data.map((u) => u.id);
    assert.ok(!pubIds.includes("contractor_1"));

    // Mentioning unauthorized contractor fails with 422
    const badRes = await request("/api/cases/cmt-case-2/comments", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({
        body: "Trying to mention unauthorized user",
        visibility: "internal",
        mentioned_user_ids: ["contractor_1"],
      }),
    });
    assert.equal(badRes.status, 422);

    // Mentioning only eng_2 (plus self pm) notifies ONLY eng_2
    const okRes = await request("/api/cases/cmt-case-2/comments", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({
        body: "@李小華 please check",
        visibility: "internal",
        mentioned_user_ids: ["eng_2", "pm"],
      }),
    });
    assert.equal(okRes.status, 201);

    const notifs = db
      .prepare("SELECT user_id, event_type, target_id FROM notifications WHERE target_id = ? AND event_type = 'case_mention'")
      .all("cmt-case-2");
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].user_id, "eng_2");
  });
});

test("comments: A2 grants @mentioned internal engineer view-only access and soft-delete revokes it; edit/delete are author-only", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const pm = await login("pm");
    const eng1 = await login("eng_1");
    const eng3 = await login("eng_3");

    createCase("cmt-case-a2", "eng_1", "processing");

    // Before mention, eng_3 cannot view cmt-case-a2
    assert.equal((await request("/api/cases/cmt-case-a2", { headers: auth(eng3) })).status, 403);

    // PM creates comment mentioning eng_3
    const createRes = await request("/api/cases/cmt-case-a2/comments", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({
        body: "@張志豪 please review this defect",
        visibility: "internal",
        mentioned_user_ids: ["eng_3"],
      }),
    });
    assert.equal(createRes.status, 201);
    const commentId = (await createRes.json()).data.id;

    // Now eng_3 can view case detail and list, but CANNOT edit the case
    const detailRes = await request("/api/cases/cmt-case-a2", { headers: auth(eng3) });
    assert.equal(detailRes.status, 200);
    const listRes = await request("/api/cases", { headers: auth(eng3) });
    const listIds = (await listRes.json()).data.map((c) => c.id);
    assert.ok(listIds.includes("cmt-case-a2"));

    const editCaseRes = await request("/api/cases/cmt-case-a2", {
      method: "PATCH",
      headers: auth(eng3, JSON_HDR),
      body: JSON.stringify({ remark: "unauthorized edit" }),
    });
    assert.equal(editCaseRes.status, 403);

    // Non-author (eng_1) cannot edit or delete PM's comment
    assert.equal(
      (
        await request(`/api/cases/cmt-case-a2/comments/${commentId}`, {
          method: "PATCH",
          headers: auth(eng1, JSON_HDR),
          body: JSON.stringify({ body: "hijack" }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(`/api/cases/cmt-case-a2/comments/${commentId}`, {
          method: "DELETE",
          headers: auth(eng1),
        })
      ).status,
      403,
    );

    // Author (PM) edits comment adding eng_4 -> only eng_4 receives new mention notification
    const patchRes = await request(`/api/cases/cmt-case-a2/comments/${commentId}`, {
      method: "PATCH",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({
        body: "@張志豪 @陳建宏 please review",
        mentioned_user_ids: ["eng_3", "eng_4"],
      }),
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()).data;
    assert.ok(patched.edited_at);

    const mentionUsers = db
      .prepare("SELECT user_id FROM notifications WHERE target_id = ? AND event_type = 'case_mention' ORDER BY created_at, user_id")
      .all("cmt-case-a2")
      .map((r) => r.user_id);
    assert.deepEqual(mentionUsers.sort(), ["eng_3", "eng_4"]);

    // Author soft-deletes comment -> hidden from GET and revokes eng_3's A2 visibility
    const delRes = await request(`/api/cases/cmt-case-a2/comments/${commentId}`, {
      method: "DELETE",
      headers: auth(pm),
    });
    assert.equal(delRes.status, 200);
    assert.equal((await request("/api/cases/cmt-case-a2", { headers: auth(eng3) })).status, 403);

    const pmComments = (await (await request("/api/cases/cmt-case-a2/comments", { headers: auth(pm) })).json()).data;
    assert.equal(pmComments.length, 0);

    const actions = db
      .prepare("SELECT action FROM audit_logs WHERE entity_type = 'case_comment' AND entity_id = ?")
      .all("cmt-case-a2")
      .map((r) => r.action);
    assert.ok(actions.includes("comment_create"));
    assert.ok(actions.includes("comment_edit"));
    assert.ok(actions.includes("comment_delete"));
  });
});
