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

      console.log('BOT_ENGINE_OK');
    `;

    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "test", DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir },
    });
    assert.ok(stdout.includes("BOT_ENGINE_OK"));
  });
});
