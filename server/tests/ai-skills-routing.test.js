import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { withServer } from "./test-helper.js";

const execFileAsync = promisify(execFile);
const JSON_HDR = { "content-type": "application/json" };

test("ai-skills & routing: migration, budget, built-in protection, RBAC, routing guardrails, and MCP 2-layer", async (t) => {
  await withServer(t, async ({ request, login, auth, databasePath, uploadDir }) => {
    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");

    // 1. RBAC: non-admin receives 403 on all /api/admin/ai-skills* and /api/admin/ai/test-route
    for (const token of [pm, eng1]) {
      assert.equal((await request("/api/admin/ai-skills", { headers: auth(token) })).status, 403);
      assert.equal(
        (await request("/api/admin/ai-skills", {
          method: "POST",
          headers: auth(token, JSON_HDR),
          body: JSON.stringify({ name: "x", description: "x", scope: "all", content: "x" }),
        })).status,
        403,
      );
      assert.equal(
        (await request("/api/admin/ai-skills/aisk_builtin_common", {
          method: "PATCH",
          headers: auth(token, JSON_HDR),
          body: JSON.stringify({ enabled: false }),
        })).status,
        403,
      );
      assert.equal(
        (await request("/api/admin/ai-skills/aisk_builtin_common/reset", {
          method: "POST",
          headers: auth(token),
        })).status,
        403,
      );
      assert.equal(
        (await request("/api/admin/ai-skills/aisk_builtin_common", {
          method: "DELETE",
          headers: auth(token),
        })).status,
        403,
      );
      assert.equal(
        (await request("/api/admin/ai/test-route", {
          method: "POST",
          headers: auth(token, JSON_HDR),
          body: JSON.stringify({ feature: "case_field_assist" }),
        })).status,
        403,
      );
    }

    // 2. Built-in seed present via GET /api/admin/ai-skills
    const listRes = await request("/api/admin/ai-skills", { headers: auth(admin) });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()).data;
    assert.equal(listBody.skills.filter((s) => s.is_builtin).length, 4);
    assert.equal(listBody.budgets.photo_prefill.budgetChars, 3000);
    assert.equal(listBody.budgets.mcp.budgetChars, 6000);

    // 3. Built-in protection: DELETE returns 400; edit + reset restores default & writes audit_logs
    const delBuiltin = await request("/api/admin/ai-skills/aisk_builtin_common", {
      method: "DELETE",
      headers: auth(admin),
    });
    assert.equal(delBuiltin.status, 400);

    const patchBuiltin = await request("/api/admin/ai-skills/aisk_builtin_common", {
      method: "PATCH",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ content: "TEMPORARY MODIFIED CONTENT", priority: 10 }),
    });
    assert.equal(patchBuiltin.status, 200);
    assert.equal((await patchBuiltin.json()).data.content, "TEMPORARY MODIFIED CONTENT");

    const resetBuiltin = await request("/api/admin/ai-skills/aisk_builtin_common/reset", {
      method: "POST",
      headers: auth(admin),
    });
    assert.equal(resetBuiltin.status, 200);
    const resetData = (await resetBuiltin.json()).data;
    assert.equal(resetData.priority, 200);
    assert.ok(resetData.content.includes("台灣繁體中文"));

    // 4. Custom skill create, trade_id filter, and soft-delete (archive)
    const createRes = await request("/api/admin/ai-skills", {
      method: "POST",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({
        name: "水電滲水排查原則",
        description: "僅限水工種使用之滲水判讀提示",
        scope: "photo_prefill",
        trade_id: "水",
        priority: 300,
        content: "先確認是否為給水管或排水管接頭滲水。",
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).data;

    // 5. Validation: >1500 chars rejected
    const tooLong = await request("/api/admin/ai-skills", {
      method: "POST",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({
        name: "Too Long",
        description: "Test cap",
        scope: "all",
        content: "字".repeat(1501),
      }),
    });
    assert.equal(tooLong.status, 422);

    // 6. Archive custom skill hides it from active list
    const delCustom = await request(`/api/admin/ai-skills/${created.id}`, {
      method: "DELETE",
      headers: auth(admin),
    });
    assert.equal(delCustom.status, 200);
    const afterDel = (await (await request("/api/admin/ai-skills", { headers: auth(admin) })).json()).data;
    assert.equal(afterDel.skills.some((s) => s.id === created.id), false);

    // 7. MCP 2-layer get_site_context_rules via preview endpoint
    const mcpIdxRes = await request("/api/mcp/tools/get_site_context_rules/test", {
      method: "POST",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ arguments: { scope: "mcp" } }),
    });
    assert.equal(mcpIdxRes.status, 200);
    const mcpIdx = (await mcpIdxRes.json()).data;
    assert.equal(mcpIdx.mode, "index");
    assert.ok(mcpIdx.skills.length >= 2);
    assert.equal("content" in mcpIdx.skills[0], false);

    const mcpLoadRes = await request("/api/mcp/tools/get_site_context_rules/test", {
      method: "POST",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ arguments: { skill_ids: ["aisk_builtin_mcp"] } }),
    });
    assert.equal(mcpLoadRes.status, 200);
    const mcpLoad = (await mcpLoadRes.json()).data;
    assert.equal(mcpLoad.mode, "content");
    assert.equal(mcpLoad.skills.length, 1);
    assert.ok(mcpLoad.skills[0].content.includes("case_no"));

    // 8. In-process unit checks: migration legacy text, wrapSiteRules maxChars, budget truncation, trade_id filter, routing guardrails
    const script = `
      import assert from 'node:assert/strict';
      import { db } from './src/db.ts';
      import { wrapSiteRules } from './src/lib/aiSafety.ts';
      import { resolveSiteSkills, createSkill } from './src/services/aiSkillService.ts';
      import { resolveRoute, completeSingleShot, testFeatureRoute } from './src/services/llmRouterService.ts';
      import { MIGRATIONS } from './src/migrations.ts';

      // wrapSiteRules honors parameterized maxChars
      assert.ok(wrapSiteRules('A'.repeat(3000), 2500).length < 2540);
      assert.ok(wrapSiteRules('B'.repeat(4000), 3500).length > 3500);

      // Audit logs captured reset_default & archived snapshots
      const auditActions = db.prepare("SELECT action FROM audit_logs WHERE entity_type = 'ai_skill'").all().map((r) => r.action);
      assert.ok(auditActions.includes('reset_default'));
      assert.ok(auditActions.includes('archived'));

      // Trade filtering: trade_id omitted excludes trade-specific skills; trade_id provided includes NULL + matching
      const tradeSkill = createSkill('admin', {
        name: '空調技能',
        description: '空調專用',
        scope: 'photo_prefill',
        trade_id: '空調',
        priority: 400,
        content: '檢查保溫材與排水盤',
      });
      const noTradeRes = resolveSiteSkills('photo_prefill', null);
      assert.equal(noTradeRes.appliedSkillIds.includes(tradeSkill.id), false);
      const withTradeRes = resolveSiteSkills('photo_prefill', '空調');
      assert.equal(withTradeRes.appliedSkillIds.includes(tradeSkill.id), true);

      // Budget soft-truncation marks truncated = true
      createSkill('admin', { name: 'Fill 1', description: 'd', scope: 'case_field_assist', priority: 90, content: '甲'.repeat(1450) });
      createSkill('admin', { name: 'Fill 2', description: 'd', scope: 'case_field_assist', priority: 80, content: '乙'.repeat(1450) });
      const overflowRes = resolveSiteSkills('case_field_assist', null);
      assert.equal(overflowRes.truncated, true);
      assert.ok(overflowRes.usedChars <= overflowRes.budgetChars);
      assert.ok(overflowRes.excludedSkillIds.length >= 1);

      // Legacy migration test: non-empty ai_site_rules_text migrates once and clears
      const mig15 = MIGRATIONS.find((m) => m.version === '015_ai_skills_and_feature_routes');
      db.prepare("DELETE FROM ai_skills WHERE id = 'aisk_legacy_site_rules'").run();
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_site_rules_text', '2F 潔淨室預設派陳工程師')").run();
      mig15.up(db);
      const migrated = db.prepare("SELECT * FROM ai_skills WHERE id = 'aisk_legacy_site_rules'").get();
      assert.ok(migrated);
      assert.equal(migrated.priority, 200);
      assert.equal(migrated.scope, 'all');
      assert.equal(db.prepare("SELECT value FROM system_settings WHERE key = 'ai_site_rules_text'").get().value, '');

      // Re-running migration when empty skips cleanly and does not duplicate built-ins
      mig15.up(db);
      assert.equal(db.prepare("SELECT COUNT(*) AS c FROM ai_skills WHERE is_builtin = 1").get().c, 4);

      // Per-feature routing precedence & strict guardrails
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_active_provider', 'openai')").run();
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_active_model', 'gpt-4o')").run();
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_feature_routes_json', ?)").run(
        JSON.stringify({
          photo_prefill: { provider: 'gemini', model: 'gemini-2.5-flash' },
          case_field_assist: { provider: 'ollama', model: 'llama3.2' },
        }),
      );
      const pr = resolveRoute('photo_prefill');
      assert.equal(pr.provider, 'gemini');
      assert.equal(pr.model, 'gemini-2.5-flash');
      assert.equal(pr.source, 'feature_route');

      const cr = resolveRoute('case_field_assist');
      assert.equal(cr.provider, 'ollama');
      assert.equal(cr.source, 'feature_route');

      // local_only blocks cloud override with 403 + ai_call_logs status='blocked'
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_local_only', 'true')").run();
      await assert.rejects(
        () => completeSingleShot({ actorId: 'admin', feature: 'photo_prefill', systemPrompt: 's', userPrompt: 'u' }),
        (err) => err.status === 403 && err.code === 'local_only_blocked',
      );
      const lastBlocked = db.prepare("SELECT status, provider FROM ai_call_logs ORDER BY rowid DESC LIMIT 1").get();
      assert.equal(lastBlocked.status, 'blocked');
      assert.equal(lastBlocked.provider, 'gemini');

      // Unconfigured routed provider fails fast with 400 (no silent fallback)
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_local_only', 'false')").run();
      delete process.env.GEMINI_API_KEY;
      await assert.rejects(
        () => completeSingleShot({ actorId: 'admin', feature: 'photo_prefill', systemPrompt: 's', userPrompt: 'u' }),
        (err) => err.status === 400 && err.code === 'ai_provider_not_configured',
      );

      // testFeatureRoute sends valid embedded 16x16 PNG for photo_prefill and logs feature='sandbox'
      const sharp = (await import('sharp')).default;
      process.env.GEMINI_API_KEY = 'AIzaTestKey1234567890';
      let sawImage = false;
      let imageValid16x16 = false;
      globalThis.fetch = async (_url, init) => {
        const body = JSON.parse(String(init.body));
        const imgPart = body.contents?.[0]?.parts?.find((p) => p.inline_data?.mime_type === 'image/png');
        sawImage = Boolean(imgPart);
        if (imgPart?.inline_data?.data) {
          const meta = await sharp(Buffer.from(imgPart.inline_data.data, 'base64')).metadata();
          imageValid16x16 = meta.format === 'png' && meta.width === 16 && meta.height === 16;
        }
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'OK' }] } }],
          usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 1 },
        }), { status: 200 });
      };
      const testRes = await testFeatureRoute('admin', { feature: 'photo_prefill', provider: 'gemini', model: 'gemini-3.5-flash-lite' });
      assert.equal(testRes.ok, true);
      assert.equal(sawImage, true);
      assert.equal(imageValid16x16, true);
      const lastSandbox = db.prepare("SELECT feature, status FROM ai_call_logs ORDER BY rowid DESC LIMIT 1").get();
      assert.equal(lastSandbox.feature, 'sandbox');
      assert.equal(lastSandbox.status, 'ok');

      console.log('AI_SKILLS_ROUTING_OK');
    `;

    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(stdout, /AI_SKILLS_ROUTING_OK/);
  });
});
