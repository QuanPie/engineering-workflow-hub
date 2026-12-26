import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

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

test("mcp: stateless auth, 405 methods, host/origin allowlist, RBAC, 8 tools, 3 prompts, and 24 KB cap", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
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
    const engDenied = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(eng1, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "Eng Denied" }),
    });
    assert.equal(engDenied.status, 403);
    const tpDenied = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(thirdParty, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "TP Denied" }),
    });
    assert.equal(tpDenied.status, 403);

    // Admin enables third_party for MCP via automation-settings
    const enableRes = await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, { "content-type": "application/json" }),
      body: JSON.stringify({ mcp_allowed_roles: ["admin", "pm", "third_party"] }),
    });
    assert.equal(enableRes.status, 200);
    assert.equal((await (await request("/api/mcp/access", { headers: auth(thirdParty) })).json()).data.allowed, true);

    // Create PM and third_party PATs
    const pmPatRes = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(pm, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "PM Laptop" }),
    });
    assert.equal(pmPatRes.status, 201);
    const pmPat = (await pmPatRes.json()).data;

    const tpPatRes = await request("/api/mcp/tokens", {
      method: "POST",
      headers: auth(thirdParty, { "content-type": "application/json" }),
      body: JSON.stringify({ name: "TP Client" }),
    });
    const tpPat = (await tpPatRes.json()).data;

    // Invalid token -> 401
    assert.equal((await mcpRpc(request, "mcp_pat_invalid", "tools/list")).status, 401);

    // Disallowed Origin -> 403
    const badOrigin = await mcpRpc(request, pmPat.token, "tools/list", {}, { origin: "https://evil.example" });
    assert.equal(badOrigin.status, 403);

    // List tools: 8 read-only tools with full annotations
    const toolsRes = await mcpRpc(request, pmPat.token, "tools/list");
    assert.equal(toolsRes.status, 200);
    const toolsBody = await parseMcpBody(toolsRes);
    const tools = toolsBody.result.tools;
    assert.equal(tools.length, 8);
    for (const tool of tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.annotations.idempotentHint, true);
      assert.equal(tool.annotations.openWorldHint, false);
    }

    // List prompts: 3 templates
    const promptsRes = await mcpRpc(request, pmPat.token, "prompts/list");
    assert.equal(promptsRes.status, 200);
    const promptsBody = await parseMcpBody(promptsRes);
    assert.equal(promptsBody.result.prompts.length, 3);

    // Create internal case + oversized cases for 24 KB cap
    createCase("mcp-priv", "eng_1", "processing");
    db.prepare("UPDATE cases SET visibility = 'internal' WHERE id = 'mcp-priv'").run();
    const bigDesc = "缺失詳情".repeat(300);
    for (let i = 0; i < 30; i += 1) {
      createCase(`mcp-big-${i}`, "eng_1", "processing");
      db.prepare("UPDATE cases SET description = ? WHERE id = ?").run(bigDesc, `mcp-big-${i}`);
    }

    // third_party cannot view internal case or call dispatch clusters / workload
    const denyDetail = await mcpRpc(request, tpPat.token, "tools/call", {
      name: "get_case_detail",
      arguments: { case_id: "mcp-priv" },
    });
    const denyDetailBody = await parseMcpBody(denyDetail);
    assert.equal(denyDetailBody.result.isError, true);

    const denyCluster = await mcpRpc(request, tpPat.token, "tools/call", {
      name: "get_dispatch_clusters",
      arguments: {},
    });
    assert.equal((await parseMcpBody(denyCluster)).result.isError, true);

    const denyWorkload = await mcpRpc(request, tpPat.token, "tools/call", {
      name: "get_workload_summary",
      arguments: {},
    });
    assert.equal((await parseMcpBody(denyWorkload)).result.isError, true);

    // Oversized list_cases must cap at <= 24 KB and set truncated: true
    const listRes = await mcpRpc(request, pmPat.token, "tools/call", {
      name: "list_cases",
      arguments: { limit: 50 },
    });
    const listBody = await parseMcpBody(listRes);
    const payloadText = listBody.result.content[0].text;
    assert.ok(Buffer.byteLength(payloadText, "utf8") <= 24 * 1024);
    const parsedPayload = JSON.parse(payloadText);
    assert.equal(parsedPayload.truncated, true);

    // Confirm ai_call_logs recorded args_hash, result_bytes, truncated
    const logRow = db.prepare("SELECT args_hash, result_bytes, truncated FROM ai_call_logs WHERE tool_name = 'list_cases' ORDER BY rowid DESC LIMIT 1").get();
    assert.ok(logRow.args_hash && logRow.args_hash.length === 64);
    assert.ok(logRow.result_bytes <= 24 * 1024);
    assert.equal(logRow.truncated, 1);

    // Revoking PAT immediately returns 401
    assert.equal((await request(`/api/mcp/tokens/${pmPat.meta.id}`, { method: "DELETE", headers: auth(pm) })).status, 200);
    assert.equal((await mcpRpc(request, pmPat.token, "tools/list")).status, 401);
  });
});
