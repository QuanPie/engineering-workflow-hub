import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { withServer } from "./test-helper.js";

const execFileAsync = promisify(execFile);
const JSON_HDR = { "content-type": "application/json", accept: "application/json, text/event-stream" };

async function mcpRpc(request, token, method, params = {}, extraHeaders = {}) {
  const res = await request("/api/mcp", {
    method: "POST",
    headers: {
      ...JSON_HDR,
      authorization: `Bearer ${token}`,
      ...extraHeaders,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return res;
}

async function parseMcpBody(res) {
  const ct = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (ct.includes("text/event-stream")) {
    const line = text.split("\n").find((l) => l.startsWith("data: "));
    return line ? JSON.parse(line.slice(6)) : null;
  }
  return JSON.parse(text);
}

test("mcp B2.0: internal-only gate, IDOR fix, role-scoped catalog, lifecycle caps, throttle, layered 24 KB cap", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db, databasePath, uploadDir }) => {
    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");
    const thirdParty = await login("third_party");

    // GET / DELETE must return 405 with Allow: POST
    const getRes = await request("/api/mcp", { method: "GET" });
    assert.equal(getRes.status, 405);
    assert.equal(getRes.headers.get("allow"), "POST");
    const delRes = await request("/api/mcp", { method: "DELETE" });
    assert.equal(delRes.status, 405);

    // Query-string token must be rejected with 401
    const qsRes = await request("/api/mcp?token=abc", { method: "POST", headers: JSON_HDR, body: "{}" });
    assert.equal(qsRes.status, 401);

    // Default allowed roles: only admin & pm
    assert.equal((await (await request("/api/mcp/access", { headers: auth(admin) })).json()).data.allowed, true);
    assert.equal((await (await request("/api/mcp/access", { headers: auth(pm) })).json()).data.allowed, true);
    assert.equal((await (await request("/api/mcp/access", { headers: auth(eng1) })).json()).data.allowed, false);
    assert.equal((await (await request("/api/mcp/access", { headers: auth(thirdParty) })).json()).data.allowed, false);

    // Console preview endpoints enforce role gate
    assert.equal((await request("/api/mcp/tools", { headers: auth(eng1) })).status, 403);
    assert.equal((await request("/api/mcp/tools", { headers: auth(thirdParty) })).status, 403);
    assert.equal(
      (await request("/api/mcp/tools/list_cases/test", { method: "POST", headers: auth(thirdParty, { "content-type": "application/json" }), body: "{}" })).status,
      403,
    );

    // Admin cannot add third_party or contractor to mcp_allowed_roles
    for (const badRole of ["third_party", "contractor"]) {
      const badRes = await request("/api/admin/automation-settings", {
        method: "PUT",
        headers: auth(admin, { "content-type": "application/json" }),
        body: JSON.stringify({ mcp_allowed_roles: ["admin", "pm", badRole] }),
      });
      assert.equal(badRes.status, 422);
    }

    // Admin enables internal engineer
    const enableEngRes = await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ mcp_allowed_roles: ["admin", "pm", "engineer"] }),
    });
    assert.equal(enableEngRes.status, 200);
    assert.equal((await (await request("/api/mcp/access", { headers: auth(eng1) })).json()).data.allowed, true);
    assert.equal((await (await request("/api/mcp/access", { headers: auth(thirdParty) })).json()).data.allowed, false);

    // Create PM and internal engineer PATs
    const pmPatRes = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "PM Laptop" }),
    });
    assert.equal(pmPatRes.status, 201);
    const pmPat = (await pmPatRes.json()).data;
    assert.deepEqual(pmPat.meta.scopes, ["read"]);
    assert.ok(pmPat.meta.expires_at);

    const engPatRes = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(eng1, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Eng Laptop" }),
    });
    assert.equal(engPatRes.status, 201);
    const engPat = (await engPatRes.json()).data;

    // PAT expiry validation: null and > 180 rejected
    const nullExp = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Never Expire", expires_in_days: null }),
    });
    assert.equal(nullExp.status, 422);
    const tooLongExp = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Too Long", expires_in_days: 181 }),
    });
    assert.equal(tooLongExp.status, 422);

    // Invalid token -> 401
    assert.equal((await mcpRpc(request, "mcp_pat_invalid", "tools/list")).status, 401);

    // Disallowed Origin -> 403
    const badOrigin = await mcpRpc(request, pmPat.token, "tools/list", {}, { origin: "https://evil.example" });
    assert.equal(badOrigin.status, 403);

    // PM tools/list: 8 read-only tools & 3 prompts
    const pmToolsBody = await parseMcpBody(await mcpRpc(request, pmPat.token, "tools/list"));
    assert.equal(pmToolsBody.result.tools.length, 8);
    for (const tool of pmToolsBody.result.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.annotations.idempotentHint, true);
      assert.equal(tool.annotations.openWorldHint, false);
    }
    const pmPromptsBody = await parseMcpBody(await mcpRpc(request, pmPat.token, "prompts/list"));
    assert.equal(pmPromptsBody.result.prompts.length, 3);

    // Engineer tools/list: 7 tools (no get_dispatch_clusters) & 2 prompts (no duplicate_and_risk_audit)
    const engToolsBody = await parseMcpBody(await mcpRpc(request, engPat.token, "tools/list"));
    assert.equal(engToolsBody.result.tools.length, 7);
    assert.ok(!engToolsBody.result.tools.some((tool) => tool.name === "get_dispatch_clusters"));
    const engPromptsBody = await parseMcpBody(await mcpRpc(request, engPat.token, "prompts/list"));
    assert.equal(engPromptsBody.result.prompts.length, 2);
    assert.ok(!engPromptsBody.result.prompts.some((p) => p.name === "duplicate_and_risk_audit"));

    // Engineer console catalog also role-filtered
    const engCatalog = (await (await request("/api/mcp/tools", { headers: auth(eng1) })).json()).data;
    assert.equal(engCatalog.tools.length, 7);
    assert.equal(engCatalog.prompts.length, 2);

    // Create private case owned by eng_2 and oversized cases for 24 KB cap
    createCase("mcp-eng2-priv", "eng_2", "processing");
    db.prepare("UPDATE cases SET visibility = 'internal', entered_by = 'pm' WHERE id = 'mcp-eng2-priv'").run();
    const bigDesc = "缺失詳情".repeat(300);
    for (let i = 0; i < 30; i += 1) {
      createCase(`mcp-big-${i}`, "eng_1", "processing");
      db.prepare("UPDATE cases SET description = ? WHERE id = ?").run(bigDesc, `mcp-big-${i}`);
    }

    // find_similar_cases IDOR fix: eng_1 cannot query similarity for eng_2's case
    const idorBody = await parseMcpBody(
      await mcpRpc(request, engPat.token, "tools/call", {
        name: "find_similar_cases",
        arguments: { case_id: "mcp-eng2-priv" },
      }),
    );
    assert.equal(idorBody.result.isError, true);
    assert.match(idorBody.result.content[0].text, /forbidden/);

    // Engineer cannot call get_case_detail for eng_2's case or get_dispatch_clusters
    const denyDetailBody = await parseMcpBody(
      await mcpRpc(request, engPat.token, "tools/call", {
        name: "get_case_detail",
        arguments: { case_id: "mcp-eng2-priv" },
      }),
    );
    assert.equal(denyDetailBody.result.isError, true);

    const denyClusterBody = await parseMcpBody(
      await mcpRpc(request, engPat.token, "tools/call", {
        name: "get_dispatch_clusters",
        arguments: {},
      }),
    );
    assert.equal(denyClusterBody.result.isError, true);

    // Oversized list_cases caps at <= 24 KB and logs token_id
    const listBody = await parseMcpBody(
      await mcpRpc(request, pmPat.token, "tools/call", {
        name: "list_cases",
        arguments: { limit: 50 },
      }),
    );
    const payloadText = listBody.result.content[0].text;
    assert.ok(Buffer.byteLength(payloadText, "utf8") <= 24 * 1024);
    assert.equal(JSON.parse(payloadText).truncated, true);

    const logRow = db
      .prepare("SELECT args_hash, result_bytes, truncated, token_id FROM ai_call_logs WHERE tool_name = 'list_cases' ORDER BY created_at DESC, id DESC LIMIT 1")
      .get();
    assert.ok(logRow.args_hash && logRow.args_hash.length === 64);
    assert.ok(logRow.result_bytes <= 24 * 1024);
    assert.equal(logRow.truncated, 1);
    assert.equal(logRow.token_id, pmPat.meta.id);

    // last_used_at write throttle: back-to-back calls within 5 min keep same timestamp
    const firstUsed = db.prepare("SELECT last_used_at FROM mcp_api_tokens WHERE id = ?").get(pmPat.meta.id).last_used_at;
    assert.ok(firstUsed);
    await mcpRpc(request, pmPat.token, "tools/call", { name: "get_site_context_rules", arguments: {} });
    const secondUsed = db.prepare("SELECT last_used_at FROM mcp_api_tokens WHERE id = ?").get(pmPat.meta.id).last_used_at;
    assert.equal(secondUsed, firstUsed);

    // Verify fail-closed Host check & layered 24 KB trimmer via tsx
    const script = `
      import assert from 'node:assert/strict';
      import { isHostOriginAllowed } from './src/services/mcpServerService.ts';
      import { isRoleAllowedMcp } from './src/services/digestSchedulerService.ts';
      import { capCaseDetailPayload } from './src/services/mcpCaseCardService.ts';

      assert.equal(isHostOriginAllowed({ headers: {} }), false);
      assert.equal(isHostOriginAllowed({ headers: { host: '127.0.0.1:3000' } }), true);
      assert.equal(isRoleAllowedMcp({ actor: 'ext1', role: 'engineer', external: true }), false);
      assert.equal(isRoleAllowedMcp({ actor: 'tp1', role: 'third_party', external: false }), false);

      const bigUpdates = Array.from({ length: 20 }, (_, i) => ({ id: 'u' + i, body: '進度'.repeat(600) }));
      const trimmed = capCaseDetailPayload({ case: { id: 'c1', description: 'desc' }, updates: bigUpdates, reviews: [{ id: 'r1', comment: 'x'.repeat(2000) }], blockers: [] });
      assert.equal(trimmed.truncated, true);
      assert.ok(trimmed.resultBytes <= 24 * 1024);
      assert.ok(trimmed.payload.case && trimmed.payload.case.id === 'c1');
      assert.equal(trimmed.payload.reviews.length, 0);
      console.log('B2_0_UNIT_OK');
    `;
    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(stdout, /B2_0_UNIT_OK/);

    // Revoking PM PAT immediately returns 401
    assert.equal((await request(`/api/mcp/tokens/${pmPat.meta.id}`, { method: "DELETE", headers: auth(pm) })).status, 200);
    assert.equal((await mcpRpc(request, pmPat.token, "tools/list")).status, 401);

    // Active PAT cap: max 5 active tokens per user
    const createdIds = [];
    for (let i = 1; i <= 5; i += 1) {
      const extraRes = await request("/api/mcp/tokens", {
        method: "POST",
        headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ name: `PM Extra ${i}` }),
      });
      assert.equal(extraRes.status, 201);
      createdIds.push((await extraRes.json()).data.meta.id);
    }
    const sixthRes = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "PM Extra 6" }),
    });
    assert.equal(sixthRes.status, 422);
    assert.equal((await sixthRes.json()).error, "token_limit_reached");

    // Pagination & revoked filtering on GET /api/mcp/tokens
    const pmActiveOnly = await (await request("/api/mcp/tokens?limit=2&offset=0", { headers: auth(pm) })).json();
    assert.equal(pmActiveOnly.limit, 2);
    assert.equal(pmActiveOnly.offset, 0);
    assert.equal(pmActiveOnly.total, 5);
    assert.equal(pmActiveOnly.data.length, 2);
    assert.ok(pmActiveOnly.data.every((row) => row.revoked_at === null && row.user_id === "pm"));

    const pmWithRevoked = await (await request("/api/mcp/tokens?limit=10&offset=0&include_revoked=true", { headers: auth(pm) })).json();
    assert.equal(pmWithRevoked.total, 6);
    assert.ok(pmWithRevoked.data.some((row) => row.id === pmPat.meta.id && row.revoked_at !== null));

    const adminActive = await (await request("/api/mcp/tokens?limit=10&offset=0", { headers: auth(admin) })).json();
    assert.equal(adminActive.total, 6);
    assert.ok(adminActive.data.some((row) => row.user_id === "pm"));
    assert.ok(adminActive.data.some((row) => row.user_id === "eng_1"));

    // Revoking one allows creating a new token again
    assert.equal((await request(`/api/mcp/tokens/${createdIds[0]}`, { method: "DELETE", headers: auth(pm) })).status, 200);
    const afterRevokeRes = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "PM Replacement" }),
    });
    assert.equal(afterRevokeRes.status, 201);
  });
});
