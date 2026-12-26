import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHmac } from "node:crypto";
import test from "node:test";
import { promisify } from "node:util";
import { withServer } from "./test-helper.js";

const execFileAsync = promisify(execFile);
const JSON_HDR = { "content-type": "application/json" };

test("bot: bind-code API generates 6-digit code and LINE webhook enforces HMAC-SHA256 signature", async (t) => {
  await withServer(t, async ({ request, login, auth, db }) => {
    const eng1 = await login("eng_1");

    const codeRes = await request("/api/notifications/bind-code", {
      method: "POST",
      headers: auth(eng1),
    });
    assert.equal(codeRes.status, 201);
    const { code, expires_at } = (await codeRes.json()).data;
    assert.match(code, /^\d{6}$/);
    assert.ok(expires_at);

    const rapidRes = await request("/api/notifications/bind-code", {
      method: "POST",
      headers: auth(eng1),
    });
    assert.equal(rapidRes.status, 429);
    const rapidBody = await rapidRes.json();
    assert.equal(rapidBody.error, "bind_code_cooldown");
    assert.ok((rapidBody.details?.retry_after_sec ?? 0) > 0);

    // Confirm stored in DB unconsumed
    const row = db.prepare("SELECT user_id, consumed_at FROM channel_bind_codes WHERE code = ?").get(code);
    assert.equal(row.user_id, "eng_1");
    assert.equal(row.consumed_at, null);

    // LINE webhook rejects missing/invalid signature with 401
    const badRes = await request("/api/notifications/webhooks/line", {
      method: "POST",
      headers: { ...JSON_HDR, "x-line-signature": "invalid-sig" },
      body: JSON.stringify({ events: [] }),
    });
    assert.equal(badRes.status, 401);

    // Group bindings require admin/pm
    assert.equal((await request("/api/notifications/group-bindings", { headers: auth(eng1) })).status, 403);
    const pm = await login("pm");
    const gbRes = await request("/api/notifications/group-bindings", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({
        platform: "line",
        group_chat_id: "G_EXT_1",
        group_type: "external",
        contractor_id: "contractor_1",
        default_actor_id: "pm",
      }),
    });
    assert.equal(gbRes.status, 201);
    const gbId = (await gbRes.json()).data.id;

    const listGb = (await (await request("/api/notifications/group-bindings", { headers: auth(pm) })).json()).data;
    assert.equal(listGb.length, 1);
    assert.equal(listGb[0].group_type, "external");

    assert.equal(
      (await request(`/api/notifications/group-bindings/${gbId}`, { method: "DELETE", headers: auth(pm) })).status,
      200,
    );
  });
});

test("bot event engine: bind, instant push with inapp-only fallback, digest, replies, quick actions, group draft, and external group security", async (t) => {
  await withServer(t, async ({ createCase, db, databasePath, uploadDir }) => {
    createCase("bot-c1", "eng_1", "processing");
    createCase("bot-c2", "eng_1", "processing");
    db.prepare("UPDATE cases SET visibility = 'shared', contractor_user_id = 'contractor_1', due_date = '2026-01-01' WHERE id = ?").run("bot-c1");
    db.prepare("UPDATE cases SET visibility = 'internal', contractor_user_id = NULL WHERE id = ?").run("bot-c2");

    // Seed an active external group bound to contractor_1
    db.prepare(
      `INSERT INTO group_bindings (id, platform, group_chat_id, group_type, contractor_id, default_actor_id, active, created_by, created_at, updated_at)
       VALUES ('gb_test_ext', 'line', 'G_EXT_CTR1', 'external', 'contractor_1', 'pm', 1, 'pm', '2026-12-01 00:00:00', '2026-12-01 00:00:00')`,
    ).run();

    const script = `
      import assert from 'node:assert/strict';
      import { createHmac } from 'node:crypto';
      import { db } from './src/db.ts';
      import { registerChannelAdapter } from './src/services/channelAdapter.ts';
      import { createTelegramAdapter } from './src/services/telegramAdapter.ts';
      import { createLineAdapter, verifyLineSignature } from './src/services/lineAdapter.ts';
      import { issueChannelBindCode, emitCaseEvent, runDailyDigestForActor } from './src/services/eventEngineService.ts';
      import { processIncomingBotEvents } from './src/services/botCommandService.ts';

      const sentTg = [];
      const sentLine = [];
      const tinyPng = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
        0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
        0xae, 0x42, 0x60, 0x82,
      ]);
      const tg = createTelegramAdapter({
        botToken: 'test-tg-token',
        fetchFn: async (url, init) => {
          const u = String(url);
          if (u.endsWith('/getFile')) {
            return new Response(JSON.stringify({ ok: true, result: { file_path: 'photos/site.png' } }), { status: 200 });
          }
          if (u.includes('/file/bottest-tg-token/photos/site.png')) {
            return new Response(tinyPng, { status: 200, headers: { 'content-type': 'image/png' } });
          }
          sentTg.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : null });
          return new Response(JSON.stringify({ ok: true, result: { message_id: 100 + sentTg.length } }), { status: 200 });
        },
      });
      const line = createLineAdapter({
        channelSecret: 'test-line-secret',
        channelAccessToken: 'test-line-token',
        fetchFn: async (url, init) => {
          sentLine.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
          return new Response(JSON.stringify({ sentMessages: [{ id: 'lm_' + sentLine.length }] }), { status: 200 });
        },
      });
      registerChannelAdapter(tg);
      registerChannelAdapter(line);

      // 1. Verify HMAC signature helper
      const sampleBody = JSON.stringify({ events: [] });
      const validSig = createHmac('sha256', 'test-line-secret').update(sampleBody).digest('base64');
      assert.equal(verifyLineSignature(sampleBody, validSig, 'test-line-secret'), true);
      assert.equal(verifyLineSignature(sampleBody, 'wrong', 'test-line-secret'), false);

      // 2. Bind eng_1 via Telegram DM 6-digit code
      const tgCode = issueChannelBindCode('eng_1');
      await processIncomingBotEvents(tg.parseIncoming({
        update_id: 1,
        message: { message_id: 10, chat: { id: 9001, type: 'private' }, from: { id: 9001 }, text: '/bind ' + tgCode.code },
      }));
      const tgCh = db.prepare("SELECT address FROM user_channels WHERE user_id = 'eng_1' AND channel = 'telegram'").get();
      assert.equal(tgCh.address, '9001');

      // Reusing consumed code must fail (no overwrite)
      await processIncomingBotEvents(tg.parseIncoming({
        update_id: 2,
        message: { message_id: 11, chat: { id: 9999, type: 'private' }, from: { id: 9999 }, text: tgCode.code },
      }));
      const tgChStill = db.prepare("SELECT address FROM user_channels WHERE user_id = 'eng_1' AND channel = 'telegram'").get();
      assert.equal(tgChStill.address, '9001');

      // 3. Bind contractor_1 via LINE DM 6-digit code
      const lineCode = issueChannelBindCode('contractor_1');
      await processIncomingBotEvents(line.parseIncoming({
        events: [{
          type: 'message',
          replyToken: 'rt_bind_1',
          source: { type: 'user', userId: 'U_CTR_1' },
          message: { id: 'm_bind_1', type: 'text', text: lineCode.code },
        }],
      }));
      const lineCh = db.prepare("SELECT line_identity_id FROM user_channels WHERE user_id = 'contractor_1' AND channel = 'line'").get();
      assert.equal(lineCh.line_identity_id, 'U_CTR_1');
      assert.ok(sentLine.some((r) => r.url.endsWith('/v2/bot/message/reply') && r.body.replyToken === 'rt_bind_1'));

      // 4. Instant push: eng_1 receives Telegram card; unbound eng_2 falls back to notifications ONLY (inapp, zero email)
      const pushRes = await emitCaseEvent({
        type: 'case_assigned',
        caseId: 'bot-c1',
        actorId: 'pm',
        recipientUserIds: ['eng_1', 'eng_2'],
        summary: '請儘速處理',
      });
      assert.equal(pushRes.pushed, 1);
      // eng_2 cannot view bot-c1 unless assigned/mentioned, so test unbound fallback with pm
      const unboundRes = await emitCaseEvent({
        type: 'case_assigned',
        caseId: 'bot-c1',
        actorId: 'eng_1',
        recipientUserIds: ['pm'],
        summary: '通知主管',
      });
      assert.equal(unboundRes.fallbackInApp, 1);
      const pmNotif = db.prepare("SELECT channel FROM notifications WHERE user_id = 'pm' AND target_id = 'bot-c1' ORDER BY created_at DESC LIMIT 1").get();
      assert.equal(pmNotif.channel, 'inapp');

      // 5. Reply to Bot card appends public comment
      const cardMsgId = db.prepare("SELECT message_id FROM bot_message_contexts WHERE case_id = 'bot-c1' AND platform = 'telegram'").get().message_id;
      await processIncomingBotEvents(tg.parseIncoming({
        update_id: 3,
        message: {
          message_id: 20,
          chat: { id: 9001, type: 'private' },
          from: { id: 9001 },
          reply_to_message: { message_id: Number(cardMsgId) },
          text: '現場已聯絡師傅',
        },
      }));
      const updates = db.prepare("SELECT body, visibility FROM case_updates WHERE case_id = 'bot-c1'").all();
      assert.equal(updates.length, 1);
      assert.equal(updates[0].visibility, 'shared');
      assert.equal(updates[0].body, '現場已聯絡師傅');

      // 5b. Reply to Bot card with image downloads media and links evidence row
      await processIncomingBotEvents(tg.parseIncoming({
        update_id: 31,
        message: {
          message_id: 21,
          chat: { id: 9001, type: 'private' },
          from: { id: 9001 },
          reply_to_message: { message_id: Number(cardMsgId) },
          photo: [{ file_id: 'tg_pic_1', width: 1, height: 1 }],
        },
      }));
      const evCount = db.prepare("SELECT COUNT(*) AS n FROM evidence_links WHERE target_type = 'case' AND target_id = 'bot-c1' AND removed_at IS NULL").get().n;
      assert.equal(evCount, 1);

      // 6. Quick action button: 登記卡關
      await processIncomingBotEvents(tg.parseIncoming({
        update_id: 4,
        callback_query: {
          id: 'cb_1',
          data: 'action=blocker&case=bot-c1',
          from: { id: 9001 },
          message: { message_id: Number(cardMsgId), chat: { id: 9001, type: 'private' } },
        },
      }));
      const blockers = db.prepare("SELECT reason_category FROM case_blockers WHERE case_id = 'bot-c1'").all();
      assert.equal(blockers.length, 1);

      // 7. External group blocks cross-contractor / internal case bot-c2
      sentLine.length = 0;
      await processIncomingBotEvents(line.parseIncoming({
        events: [{
          type: 'postback',
          replyToken: 'rt_deny_1',
          source: { type: 'group', groupId: 'G_EXT_CTR1', userId: 'U_CTR_1' },
          postback: { data: 'action=blocker&case=bot-c2' },
        }],
      }));
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM case_blockers WHERE case_id = 'bot-c2'").get().n, 0);
      assert.ok(sentLine.some((r) => r.url.endsWith('/v2/bot/message/reply') && r.body.messages[0].text.includes('無權限')));

      // 8. Group @Bot /報修 creates pending_triage draft case and replies with free replyToken
      sentLine.length = 0;
      await processIncomingBotEvents(line.parseIncoming({
        events: [{
          type: 'message',
          replyToken: 'rt_draft_1',
          source: { type: 'group', groupId: 'G_EXT_CTR1', userId: 'U_CTR_1' },
          message: { id: 'm_draft_1', type: 'text', text: '@Bot /報修 B2 地下室滲水' },
        }],
      }));
      const draft = db.prepare("SELECT status, visibility, description FROM cases WHERE description = 'B2 地下室滲水'").get();
      assert.equal(draft.status, 'pending_triage');
      assert.equal(draft.visibility, 'shared');
      assert.ok(sentLine.some((r) => r.url.endsWith('/v2/bot/message/reply') && r.body.replyToken === 'rt_draft_1'));

      // 9. Daily digest includes overdue case and pushes Telegram card
      const digestRes = await runDailyDigestForActor({ actor: 'eng_1', role: 'engineer', external: false, display_name: '王大明' });
      assert.ok(digestRes.overdue_count >= 1);
      assert.equal(digestRes.pushed, true);

      // 10. Spaced 6-digit bind code works & unbound /start replies with instructions
      const pmCode = issueChannelBindCode('pm');
      const spacedCode = pmCode.code.slice(0, 3) + ' ' + pmCode.code.slice(3);
      sentTg.length = 0;
      await processIncomingBotEvents(tg.parseIncoming([
        { update_id: 90, message: { message_id: 90, chat: { id: 777001, type: 'private' }, from: { id: 777001 }, text: '/start' } },
      ]));
      assert.ok(sentTg.some((r) => r.url.endsWith('/sendMessage') && r.body.text.includes('6 位數綁定碼')));
      await processIncomingBotEvents(tg.parseIncoming([
        { update_id: 91, message: { message_id: 91, chat: { id: 777001, type: 'private' }, from: { id: 777001 }, text: spacedCode } },
      ]));
      const pmBound = db.prepare("SELECT address FROM user_channels WHERE user_id = 'pm' AND channel = 'telegram'").get();
      assert.equal(pmBound?.address, '777001');
      const pmBindNotif = db.prepare("SELECT event_type, target_id, channel FROM notifications WHERE user_id = 'pm' AND event_type = 'channel_bound'").get();
      assert.deepEqual({ ...pmBindNotif }, { event_type: 'channel_bound', target_id: 'telegram', channel: 'inapp' });
      assert.ok(sentTg.some((r) => r.url.endsWith('/sendMessage') && r.body.text.includes('帳號綁定完成')));

      sentTg.length = 0;
      await processIncomingBotEvents(tg.parseIncoming([
        { update_id: 92, message: { message_id: 92, chat: { id: 777001, type: 'private' }, from: { id: 777001 }, text: '/start' } },
      ]));
      assert.ok(sentTg.some((r) => r.url.endsWith('/sendMessage') && r.body.text.includes('已完成綁定') && r.body.text.includes('支援操作')));

      // 11. Admin unbind sends cancellation notice BEFORE deleting user_channels row
      const { adminUnbindUserChannel } = await import('./src/services/botBindingAdminService.ts');
      sentTg.length = 0;
      const unbindRes = await adminUnbindUserChannel('admin', 'pm', 'telegram');
      assert.equal(unbindRes.notified, true);
      assert.ok(sentTg.some((r) => r.url.endsWith('/sendMessage') && r.body.text.includes('已取消綁定')));
      assert.equal(db.prepare("SELECT address FROM user_channels WHERE user_id = 'pm' AND channel = 'telegram'").get(), undefined);

      console.log('BOT_ENGINE_OK');
    `;

    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "test", DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir },
    });
    assert.ok(stdout.includes("BOT_ENGINE_OK"));
  });
});

test("bot admin APIs: overview, issue bind-code, unbind, test-push, and RBAC", async (t) => {
  await withServer(t, async ({ request, login, auth, db }) => {
    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");

    // 1. RBAC: overview requires admin
    assert.equal((await request("/api/notifications/admin/bindings-overview", { headers: auth(eng1) })).status, 403);
    assert.equal((await request("/api/notifications/admin/bindings-overview", { headers: auth(pm) })).status, 403);

    const overviewRes = await request("/api/notifications/admin/bindings-overview", { headers: auth(admin) });
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()).data;
    assert.equal(typeof overview.channels_status.telegram.configured, "boolean");
    assert.equal(typeof overview.channels_status.line.configured, "boolean");
    assert.equal(typeof overview.summary.bound_users, "number");
    assert.ok(Array.isArray(overview.group_bindings));

    // 2. Admin can issue bind code for eng_1; non-admin gets 403; nonexistent gets 404
    assert.equal(
      (await request("/api/notifications/admin/users/eng_1/bind-code", { method: "POST", headers: auth(pm) })).status,
      403,
    );
    assert.equal(
      (await request("/api/notifications/admin/users/no_such_user/bind-code", { method: "POST", headers: auth(admin) })).status,
      404,
    );
    const issueRes = await request("/api/notifications/admin/users/eng_1/bind-code", {
      method: "POST",
      headers: auth(admin),
    });
    assert.equal(issueRes.status, 201);
    const issueData = (await issueRes.json()).data;
    assert.match(issueData.code, /^\d{6}$/);
    const issueAudit = db
      .prepare("SELECT action, actor_id FROM audit_logs WHERE entity_type = 'user_channel' AND entity_id = 'eng_1' AND action = 'bind_code_issue_admin'")
      .get();
    assert.equal(issueAudit?.actor_id, "admin");

    // 3. Test push returns 422 when unbound
    const unboundPushRes = await request("/api/notifications/admin/test-push", {
      method: "POST",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ user_id: "eng_1", platform: "telegram" }),
    });
    assert.equal(unboundPushRes.status, 422);

    // Seed Telegram binding for eng_1
    db.prepare(
      `INSERT INTO user_channels (user_id, channel, address, digest_frequency, created_at, updated_at)
       VALUES ('eng_1', 'telegram', '555000111', 'daily', '2026-12-01 00:00:00', '2026-12-01 00:00:00')`,
    ).run();

    // Test push when bound but adapter unconfigured in test env
    const pushRes = await request("/api/notifications/admin/test-push", {
      method: "POST",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ user_id: "eng_1", platform: "telegram" }),
    });
    assert.equal(pushRes.status, 200);
    const pushData = (await pushRes.json()).data;
    assert.equal(pushData.ok, false);
    assert.ok(typeof pushData.error === "string" && pushData.error.length > 0);

    // 4. Admin can unbind eng_1 telegram; audit row written; second delete returns 404
    const unbindRes = await request("/api/notifications/admin/user-channels/eng_1/telegram", {
      method: "DELETE",
      headers: auth(admin),
    });
    assert.equal(unbindRes.status, 200);
    const unbindBody = (await unbindRes.json()).data;
    assert.equal(typeof unbindBody.notified, "boolean");
    const unbindAudit = db
      .prepare("SELECT action, actor_id, old_value FROM audit_logs WHERE entity_type = 'user_channel' AND entity_id = 'eng_1' AND action = 'channel_unbind_admin'")
      .get();
    assert.equal(unbindAudit?.actor_id, "admin");
    assert.equal(unbindAudit?.old_value, "telegram");

    const secondUnbindRes = await request("/api/notifications/admin/user-channels/eng_1/telegram", {
      method: "DELETE",
      headers: auth(admin),
    });
    assert.equal(secondUnbindRes.status, 404);
  });
});

test("bot settings APIs: RBAC, mask secrets, runtime sync, clear, and audit without leaking secrets", async (t) => {
  await withServer(t, async ({ request, login, auth, db }) => {
    const admin = await login("admin");
    const pm = await login("pm");
    const eng1 = await login("eng_1");

    // 1. RBAC: admin only
    assert.equal((await request("/api/notifications/admin/bot-settings", { headers: auth(eng1) })).status, 403);
    assert.equal((await request("/api/notifications/admin/bot-settings", { headers: auth(pm) })).status, 403);
    assert.equal(
      (await request("/api/notifications/admin/bot-settings", {
        method: "PUT",
        headers: auth(pm, JSON_HDR),
        body: JSON.stringify({ telegram_bot_token: "123456:SECRET_SHOULD_FAIL" }),
      })).status,
      403,
    );

    // 2. Save Telegram token and verify masked response (raw secret never returned)
    const rawToken = "123456789:ABCDEFGH_SECRET_TOKEN_XYZ";
    const putRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ telegram_bot_token: rawToken }),
    });
    assert.equal(putRes.status, 200);
    const savedText = await putRes.text();
    assert.ok(!savedText.includes(rawToken), "raw token must not leak in response");
    const saved = JSON.parse(savedText).data;
    assert.equal(saved.telegram.configured, true);
    assert.equal(saved.telegram.bot_token.source, "db");
    assert.equal(saved.telegram.bot_token.masked_value, "1234****_XYZ");

    // 3. user-channels reflects updated channels_status live
    const ucRes = await request("/api/notifications/user-channels", { headers: auth(eng1) });
    assert.equal(ucRes.status, 200);
    const ucBody = await ucRes.json();
    assert.equal(ucBody.channels_status.telegram.configured, true);

    // 4. Audit log records update without secret value
    const auditRow = db
      .prepare("SELECT actor_id, new_value, old_value, reason FROM audit_logs WHERE entity_type = 'system_setting' AND entity_id = 'telegram_bot_token' ORDER BY created_at DESC LIMIT 1")
      .get();
    assert.equal(auditRow?.actor_id, "admin");
    assert.equal(auditRow?.new_value, "updated");
    assert.ok(!String(auditRow?.new_value ?? "").includes(rawToken));
    assert.ok(!String(auditRow?.reason ?? "").includes(rawToken));

    // 5. Clear removes DB setting
    const clearRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ clear_telegram: true }),
    });
    assert.equal(clearRes.status, 200);
    const cleared = (await clearRes.json()).data;
    assert.equal(cleared.telegram.bot_token.source === "db", false);

    // 6. Mainstream AI keys: save, mask, audit without leaking raw secrets, and clear
    const rawOpenAi = "sk-proj-SUPER_SECRET_OPENAI_9999";
    const rawGemini = "AIzaSySUPER_SECRET_GEMINI_8888";
    const rawClaude = "sk-ant-SUPER_SECRET_CLAUDE_7777";
    const aiPutRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({
        openai_api_key: rawOpenAi,
        openai_model: "gpt-4o-mini",
        gemini_api_key: rawGemini,
        anthropic_api_key: rawClaude,
      }),
    });
    assert.equal(aiPutRes.status, 200);
    const aiText = await aiPutRes.text();
    assert.ok(!aiText.includes(rawOpenAi) && !aiText.includes(rawGemini) && !aiText.includes(rawClaude));
    const aiSaved = JSON.parse(aiText).data.ai;
    assert.equal(aiSaved.openai.configured, true);
    assert.equal(aiSaved.openai.model, "gpt-4o-mini");
    assert.equal(aiSaved.gemini.configured, true);
    assert.equal(aiSaved.anthropic.configured, true);
    assert.equal(aiSaved.openai.source, "db");

    const aiClearRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ clear_openai: true, clear_gemini: true, clear_anthropic: true }),
    });
    assert.equal(aiClearRes.status, 200);
    const aiCleared = (await aiClearRes.json()).data.ai;
    assert.equal(aiCleared.openai.source === "db", false);
    assert.equal(aiCleared.gemini.source === "db", false);
    assert.equal(aiCleared.anthropic.source === "db", false);

    // 7. Ollama: base URL + optional API key (masked), clear
    const rawOllamaKey = "ollama_SUPER_SECRET_KEY_5555";
    const ollamaPutRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({
        ollama_base_url: "http://localhost:11434/",
        ollama_api_key: rawOllamaKey,
        ollama_model: "qwen2.5:7b",
      }),
    });
    assert.equal(ollamaPutRes.status, 200);
    const ollamaText = await ollamaPutRes.text();
    assert.ok(!ollamaText.includes(rawOllamaKey));
    const ollamaSaved = JSON.parse(ollamaText).data.ai.ollama;
    assert.equal(ollamaSaved.configured, true);
    assert.equal(ollamaSaved.base_url.value, "http://localhost:11434");
    assert.equal(ollamaSaved.api_key.source, "db");
    assert.equal(ollamaSaved.model, "qwen2.5:7b");

    const ollamaClearRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ clear_ollama: true }),
    });
    assert.equal(ollamaClearRes.status, 200);
    assert.equal((await ollamaClearRes.json()).data.ai.ollama.base_url.source === "db", false);

    // 8. Universal AI providers: OpenRouter + Custom OpenAI-Compatible
    const rawOrKey = "sk-or-v1-SUPER_SECRET_OR_1234";
    const rawCustomKey = "custom_SUPER_SECRET_KEY_6789";
    const univPutRes = await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({
        openrouter_api_key: rawOrKey,
        custom_ai_base_url: "https://opencode.example.com/v1/",
        custom_ai_api_key: rawCustomKey,
        custom_ai_model: "deepseek-chat",
      }),
    });
    assert.equal(univPutRes.status, 200);
    const univText = await univPutRes.text();
    assert.ok(!univText.includes(rawOrKey) && !univText.includes(rawCustomKey));
    const univAi = JSON.parse(univText).data.ai;
    assert.equal(univAi.openrouter.configured, true);
    assert.equal(univAi.custom.configured, true);
    assert.equal(univAi.custom.base_url.value, "https://opencode.example.com/v1");
    assert.equal(univAi.custom.model, "deepseek-chat");

    // 9. Cached Bot profile surfaces in bot-settings and user-channels, cleared when key is cleared
    await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ telegram_bot_token: rawToken }),
    });
    db.prepare(
      `INSERT INTO system_settings (key, value, updated_by, updated_at)
       VALUES ('telegram_bot_profile', ?, NULL, '2026-12-26 13:00:00')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(JSON.stringify({ name: "工程回報助手", username: "eng_workflow_bot" }));

    const profileSettings = (await (await request("/api/notifications/admin/bot-settings", { headers: auth(admin) })).json()).data;
    assert.equal(profileSettings.telegram.bot_profile.username, "eng_workflow_bot");
    const profileUc = (await (await request("/api/notifications/user-channels", { headers: auth(eng1) })).json()).channels_status;
    assert.equal(profileUc.telegram.bot_username, "eng_workflow_bot");
    assert.equal(profileUc.telegram.bot_name, "工程回報助手");

    await request("/api/notifications/admin/bot-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ clear_telegram: true, clear_openrouter: true, clear_custom: true }),
    });
    const afterClear = (await (await request("/api/notifications/admin/bot-settings", { headers: auth(admin) })).json()).data;
    assert.equal(afterClear.telegram.bot_profile, null);
    assert.equal(afterClear.ai.openrouter.source === "db", false);
    assert.equal(afterClear.ai.custom.base_url.source === "db", false);
  });
});
