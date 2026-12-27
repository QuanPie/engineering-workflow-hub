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

    // PAT expiry validation: null and > 365 rejected
    const nullExp = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Never Expire", expires_in_days: null }),
    });
    assert.equal(nullExp.status, 422);
    const tooLongExp = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Too Long", expires_in_days: 366 }),
    });
    assert.equal(tooLongExp.status, 422);

    // Invalid token -> 401
    assert.equal((await mcpRpc(request, "mcp_pat_invalid", "tools/list")).status, 401);

    // Disallowed Origin -> 403
    const badOrigin = await mcpRpc(request, pmPat.token, "tools/list", {}, { origin: "https://evil.example" });
    assert.equal(badOrigin.status, 403);

    // PM tools/list: 10 read-only tools & 3 prompts
    const pmToolsBody = await parseMcpBody(await mcpRpc(request, pmPat.token, "tools/list"));
    assert.equal(pmToolsBody.result.tools.length, 10);
    for (const tool of pmToolsBody.result.tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.annotations.idempotentHint, true);
      assert.equal(tool.annotations.openWorldHint, false);
    }
    const pmPromptsBody = await parseMcpBody(await mcpRpc(request, pmPat.token, "prompts/list"));
    assert.equal(pmPromptsBody.result.prompts.length, 3);

    // Engineer tools/list: 9 tools (no get_dispatch_clusters) & 2 prompts (no duplicate_and_risk_audit)
    const engToolsBody = await parseMcpBody(await mcpRpc(request, engPat.token, "tools/list"));
    assert.equal(engToolsBody.result.tools.length, 9);
    assert.ok(!engToolsBody.result.tools.some((tool) => tool.name === "get_dispatch_clusters"));
    const engPromptsBody = await parseMcpBody(await mcpRpc(request, engPat.token, "prompts/list"));
    assert.equal(engPromptsBody.result.prompts.length, 2);
    assert.ok(!engPromptsBody.result.prompts.some((p) => p.name === "duplicate_and_risk_audit"));

    // Engineer console catalog (no token scope restriction) returns 9 read + 2 write proposal tools = 11
    const engCatalog = (await (await request("/api/mcp/tools", { headers: auth(eng1) })).json()).data;
    assert.equal(engCatalog.tools.length, 11);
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

    // Oversized list_cases (standard mode) caps at <= 24 KB and logs token_id
    const listBody = await parseMcpBody(
      await mcpRpc(request, pmPat.token, "tools/call", {
        name: "list_cases",
        arguments: { limit: 50, detail_level: "standard" },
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

test("mcp B2.1: card-granular get_case_detail, list_contractors, list_active_blockers, list_cases upgrades, summary KPI, and rate limiter", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db, databasePath, uploadDir }) => {
    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");

    // Enable engineer MCP
    await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ mcp_allowed_roles: ["admin", "pm", "engineer"] }),
    });

    const pmPat = (
      await (
        await request("/api/mcp/tokens", {
          method: "POST",
          headers: auth(pm, { "content-type": "application/json" }),
          body: JSON.stringify({ name: "PM B2.1" }),
        })
      ).json()
    ).data;
    const engPat = (
      await (
        await request("/api/mcp/tokens", {
          method: "POST",
          headers: auth(eng1, { "content-type": "application/json" }),
          body: JSON.stringify({ name: "Eng B2.1" }),
        })
      ).json()
    ).data;

    // Seed contractor org, party, blocker, cases
    db.prepare("INSERT INTO organizations (id, name, created_at, updated_at) VALUES ('org_b21', '測試空調廠商', '2026-12-01 00:00:00', '2026-12-01 00:00:00')").run();
    db.prepare("INSERT INTO project_parties (id, project_id, organization_id, party_role, default_trade_id, created_at, updated_at) VALUES ('pp_b21', 'p_demo', 'org_b21', 'contractor', '空調', '2026-12-01 00:00:00', '2026-12-01 00:00:00')").run();

    createCase("b21-c1", "eng_1", "processing");
    db.prepare("UPDATE cases SET description = ?, symptom_id = '漏水', contractor_party_id = 'pp_b21', entered_by = 'pm' WHERE id = 'b21-c1'").run("長描述測試".repeat(40));
    createCase("b21-c2", "eng_2", "processing");
    db.prepare("UPDATE cases SET contractor_party_id = 'pp_b21', entered_by = 'pm', visibility = 'internal' WHERE id = 'b21-c2'").run();

    db.prepare("INSERT INTO case_blockers (id, case_id, reason_category, blocked_by_party_id, started_at, expected_resume_date, ended_at, note, created_at, updated_at) VALUES ('blk_1', 'b21-c1', 'material', 'pp_b21', '2026-12-01 00:00:00', '2026-12-10', NULL, '缺料', '2026-12-01 00:00:00', '2026-12-01 00:00:00')").run();
    db.prepare("INSERT INTO case_blockers (id, case_id, reason_category, blocked_by_party_id, started_at, expected_resume_date, ended_at, note, created_at, updated_at) VALUES ('blk_2', 'b21-c2', 'access', 'pp_b21', '2026-12-01 00:00:00', '2026-12-10', NULL, '待進場', '2026-12-01 00:00:00', '2026-12-01 00:00:00')").run();

    // 1. get_case_detail default returns summary card only (< 3 KB) with locations & evidence_counts
    const defDetail = await parseMcpBody(
      await mcpRpc(request, pmPat.token, "tools/call", {
        name: "get_case_detail",
        arguments: { case_id: "b21-c1" },
      }),
    );
    const defText = defDetail.result.content[0].text;
    assert.ok(Buffer.byteLength(defText, "utf8") < 3 * 1024);
    const defPayload = JSON.parse(defText);
    assert.ok(defPayload.summary);
    assert.ok(Array.isArray(defPayload.summary.locations));
    assert.deepEqual(defPayload.summary.evidence_counts, { before: 0, during: 0, after: 0, total: 0 });
    assert.equal(defPayload.updates, undefined);
    assert.equal(defPayload.timeline, undefined);

    // 2. get_case_detail with include: ["all"] returns all 8 cards
    const allDetail = await parseMcpBody(
      await mcpRpc(request, pmPat.token, "tools/call", {
        name: "get_case_detail",
        arguments: { case_id: "b21-c1", include: ["all"] },
      }),
    );
    const allPayload = JSON.parse(allDetail.result.content[0].text);
    for (const key of ["summary", "updates", "reviews", "blockers", "timeline", "evidences", "handovers", "relations"]) {
      assert.ok(key in allPayload, `missing card ${key}`);
    }

    // 3. list_cases compact vs standard + total_count + has_active_blocker
    const compactBody = await parseMcpBody(
      await mcpRpc(request, pmPat.token, "tools/call", {
        name: "list_cases",
        arguments: { has_active_blocker: true, limit: 10 },
      }),
    );
    const compactPayload = JSON.parse(compactBody.result.content[0].text);
    assert.equal(compactPayload.total_count, 2);
    assert.equal(compactPayload.detail_level, "compact");
    const c1Compact = compactPayload.items.find((r) => r.id === "b21-c1");
    assert.ok(c1Compact);
    assert.equal(c1Compact.symptom_id, undefined);
    assert.ok(c1Compact.description.length <= 103);

    const stdBody = await parseMcpBody(
      await mcpRpc(request, pmPat.token, "tools/call", {
        name: "list_cases",
        arguments: { detail_level: "standard", responsible_engineer_id: "eng_1", entered_by: "pm" },
      }),
    );
    const stdPayload = JSON.parse(stdBody.result.content[0].text);
    assert.equal(stdPayload.total_count, 1);
    assert.equal(stdPayload.items[0].symptom_id, "漏水");

    // 4. list_contractors & list_active_blockers respect buildCaseVisibilityWhere
    const pmContractors = JSON.parse(
      (await parseMcpBody(await mcpRpc(request, pmPat.token, "tools/call", { name: "list_contractors", arguments: { keyword: "空調" } }))).result.content[0].text,
    );
    assert.equal(pmContractors.items[0].open_cases_count, 2);

    const engContractors = JSON.parse(
      (await parseMcpBody(await mcpRpc(request, engPat.token, "tools/call", { name: "list_contractors", arguments: { keyword: "空調" } }))).result.content[0].text,
    );
    assert.equal(engContractors.items[0].open_cases_count, 1);

    const pmBlockers = JSON.parse(
      (await parseMcpBody(await mcpRpc(request, pmPat.token, "tools/call", { name: "list_active_blockers", arguments: {} }))).result.content[0].text,
    );
    assert.equal(pmBlockers.count, 2);

    const engBlockers = JSON.parse(
      (await parseMcpBody(await mcpRpc(request, engPat.token, "tools/call", { name: "list_active_blockers", arguments: {} }))).result.content[0].text,
    );
    assert.equal(engBlockers.count, 1);
    assert.equal(engBlockers.items[0].case_id, "b21-c1");

    // 5. GET /api/mcp/audit-logs/summary (admin only)
    assert.equal((await request("/api/mcp/audit-logs/summary", { headers: auth(pm) })).status, 403);
    const sumRes = await request("/api/mcp/audit-logs/summary?days=7", { headers: auth(admin) });
    assert.equal(sumRes.status, 200);
    const sum = (await sumRes.json()).data;
    assert.ok(sum.total_calls >= 6);
    assert.equal(typeof sum.p95_latency_ms, "number");
    assert.equal(typeof sum.truncation_rate, "number");
    assert.equal(typeof sum.blocked_rate, "number");
    assert.equal(typeof sum.error_rate, "number");
    assert.ok(Array.isArray(sum.top_tools) && sum.top_tools.length > 0);

    // 6. Rate limiter unit check (burst & auth-failure block)
    const rlScript = `
      import assert from 'node:assert/strict';
      process.env.MCP_TOKEN_RATE_LIMIT = '2';
      process.env.MCP_TOKEN_BURST = '2';
      process.env.MCP_AUTH_FAIL_LIMIT = '2';
      const { checkMcpTokenRateLimit, isIpAuthBlocked, recordIpAuthFailure, resetMcpRateLimitState } = await import('./src/lib/mcpRateLimit.ts');
      resetMcpRateLimitState();
      assert.equal(checkMcpTokenRateLimit('tk1').allowed, true);
      assert.equal(checkMcpTokenRateLimit('tk1').allowed, true);
      const blocked = checkMcpTokenRateLimit('tk1');
      assert.equal(blocked.allowed, false);
      assert.ok(blocked.retryAfterSec >= 1);
      recordIpAuthFailure('10.0.0.1');
      assert.equal(isIpAuthBlocked('10.0.0.1').blocked, false);
      recordIpAuthFailure('10.0.0.1');
      assert.equal(isIpAuthBlocked('10.0.0.1').blocked, true);
      console.log('RATE_LIMIT_OK');
    `;
    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "-e", rlScript], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(stdout, /RATE_LIMIT_OK/);
  });
});

test("mcp B2.2: governed write proposals, idempotency, transactional HITL approve/reject, and expiry", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");

    await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ mcp_allowed_roles: ["admin", "pm", "engineer"] }),
    });

    const pmReadPat = (
      await (
        await request("/api/mcp/tokens", {
          method: "POST",
          headers: auth(pm, { "content-type": "application/json" }),
          body: JSON.stringify({ name: "PM ReadOnly", scopes: ["read"] }),
        })
      ).json()
    ).data;
    const pmWritePat = (
      await (
        await request("/api/mcp/tokens", {
          method: "POST",
          headers: auth(pm, { "content-type": "application/json" }),
          body: JSON.stringify({ name: "PM Write", scopes: ["read", "write:drafts"] }),
        })
      ).json()
    ).data;
    const engWritePat = (
      await (
        await request("/api/mcp/tokens", {
          method: "POST",
          headers: auth(eng1, { "content-type": "application/json" }),
          body: JSON.stringify({ name: "Eng Write", scopes: ["read", "write:drafts"] }),
        })
      ).json()
    ).data;

    // 1. Scope-filtered tools/list
    const pmReadTools = (await parseMcpBody(await mcpRpc(request, pmReadPat.token, "tools/list"))).result.tools;
    assert.equal(pmReadTools.length, 10);
    assert.ok(!pmReadTools.some((t) => t.name === "propose_case_draft"));

    const pmWriteTools = (await parseMcpBody(await mcpRpc(request, pmWritePat.token, "tools/list"))).result.tools;
    assert.equal(pmWriteTools.length, 13);
    const proposeTool = pmWriteTools.find((t) => t.name === "propose_case_draft");
    assert.equal(proposeTool.annotations.readOnlyHint, false);
    assert.equal(proposeTool.annotations.destructiveHint, false);
    assert.equal(proposeTool.annotations.idempotentHint, true);

    const engWriteTools = (await parseMcpBody(await mcpRpc(request, engWritePat.token, "tools/list"))).result.tools;
    assert.equal(engWriteTools.length, 11);
    assert.ok(!engWriteTools.some((t) => t.name === "propose_dispatch_plan"));

    // Read-only PAT calling write tool directly must be blocked
    const deniedWrite = await parseMcpBody(
      await mcpRpc(request, pmReadPat.token, "tools/call", {
        name: "propose_case_draft",
        arguments: { idempotency_key: "idem_denied_1", description: "Should fail" },
      }),
    );
    assert.equal(deniedWrite.result.isError, true);

    // 2. propose_case_draft + idempotency dedupe + approve creates real case + audit_logs
    const draft1 = JSON.parse(
      (await parseMcpBody(
        await mcpRpc(request, pmWritePat.token, "tools/call", {
          name: "propose_case_draft",
          arguments: { idempotency_key: "idem_draft_001", description: "3F 空調滴水", trade_id: "空調", priority: "urgent" },
        }),
      )).result.content[0].text,
    );
    const draft2 = JSON.parse(
      (await parseMcpBody(
        await mcpRpc(request, pmWritePat.token, "tools/call", {
          name: "propose_case_draft",
          arguments: { idempotency_key: "idem_draft_001", description: "3F 空調滴水", trade_id: "空調", priority: "urgent" },
        }),
      )).result.content[0].text,
    );
    assert.equal(draft1.status, "pending");
    assert.equal(draft1.proposal_id, draft2.proposal_id);
    assert.equal(db.prepare("SELECT COUNT(*) AS cnt FROM mcp_action_proposals WHERE proposal_type = 'case_draft'").get().cnt, 1);

    const approveDraft = await request(`/api/mcp/proposals/${draft1.proposal_id}/approve`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ description: "3F 空調滴水（審核修訂）" }),
    });
    assert.equal(approveDraft.status, 200);
    const approvedDraftData = (await approveDraft.json()).data;
    assert.equal(approvedDraftData.status, "approved");
    const createdCase = db.prepare("SELECT description FROM cases WHERE id = ?").get(approvedDraftData.applied_result.case_id);
    assert.equal(createdCase.description, "3F 空調滴水（審核修訂）");
    const auditRow = db.prepare("SELECT reason FROM audit_logs WHERE entity_type = 'mcp_action_proposal' AND entity_id = ? AND action = 'approved'").get(draft1.proposal_id);
    assert.match(auditRow.reason, new RegExp(`approved_mcp_proposal:${draft1.proposal_id}`));

    // 3. propose_dispatch_plan atomic approve & reject leaves formal tables untouched
    createCase("b22-disp-1", "eng_1", "new");
    createCase("b22-disp-2", "eng_1", "new");
    const dp = JSON.parse(
      (await parseMcpBody(
        await mcpRpc(request, pmWritePat.token, "tools/call", {
          name: "propose_dispatch_plan",
          arguments: {
            idempotency_key: "idem_dp_0001",
            title: "明日派工計畫",
            items: [{ case_id: "b22-disp-1", responsible_engineer_id: "eng_2", due_date: "2026-12-30" }],
          },
        }),
      )).result.content[0].text,
    );
    const approveDp = await request(`/api/mcp/proposals/${dp.proposal_id}/approve`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({}),
    });
    assert.equal(approveDp.status, 200);
    assert.equal(db.prepare("SELECT status, responsible_engineer_id FROM cases WHERE id = 'b22-disp-1'").get().responsible_engineer_id, "eng_2");

    const dpRej = JSON.parse(
      (await parseMcpBody(
        await mcpRpc(request, pmWritePat.token, "tools/call", {
          name: "propose_dispatch_plan",
          arguments: {
            idempotency_key: "idem_dp_0002",
            title: "將駁回的派工",
            items: [{ case_id: "b22-disp-2", responsible_engineer_id: "eng_2" }],
          },
        }),
      )).result.content[0].text,
    );
    assert.equal(
      (await request(`/api/mcp/proposals/${dpRej.proposal_id}/reject`, {
        method: "POST",
        headers: auth(pm, { "content-type": "application/json" }),
        body: JSON.stringify({ review_note: "暫緩" }),
      })).status,
      200,
    );
    assert.equal(db.prepare("SELECT status, responsible_engineer_id FROM cases WHERE id = 'b22-disp-2'").get().status, "new");

    // 4. propose_internal_note forces visibility = 'internal'
    const noteProp = JSON.parse(
      (await parseMcpBody(
        await mcpRpc(request, pmWritePat.token, "tools/call", {
          name: "propose_internal_note",
          arguments: { idempotency_key: "idem_note_001", case_id: "b22-disp-1", body: "內部追蹤備註" },
        }),
      )).result.content[0].text,
    );
    const approveNote = await request(`/api/mcp/proposals/${noteProp.proposal_id}/approve`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({}),
    });
    assert.equal(approveNote.status, 200);
    const updRow = db.prepare("SELECT visibility, body FROM case_updates WHERE case_id = 'b22-disp-1' ORDER BY created_at DESC LIMIT 1").get();
    assert.equal(updRow.visibility, "internal");
    assert.equal(updRow.body, "內部追蹤備註");

    // 5. Expired proposal cannot be approved (409 proposal_expired)
    const expProp = JSON.parse(
      (await parseMcpBody(
        await mcpRpc(request, pmWritePat.token, "tools/call", {
          name: "propose_internal_note",
          arguments: { idempotency_key: "idem_exp_0001", case_id: "b22-disp-1", body: "已過期備註" },
        }),
      )).result.content[0].text,
    );
    db.prepare("UPDATE mcp_action_proposals SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(expProp.proposal_id);
    const expRes = await request(`/api/mcp/proposals/${expProp.proposal_id}/approve`, {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({}),
    });
    assert.equal(expRes.status, 409);
    assert.equal((await expRes.json()).error, "proposal_expired");
  });
});
