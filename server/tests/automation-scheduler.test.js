import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { withServer } from "./test-helper.js";

const execFileAsync = promisify(execFile);
const JSON_HDR = { "content-type": "application/json" };

test("automation-settings: validation, RBAC, dedupe, zero-noise, and emergency bypass", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db, databasePath, uploadDir }) => {
    const admin = await login("admin");
    const eng1 = await login("eng_1");

    // RBAC: non-admin cannot read or write automation settings
    assert.equal((await request("/api/admin/automation-settings", { headers: auth(eng1) })).status, 403);
    assert.equal((await request("/api/admin/automation-settings", { headers: auth(admin) })).status, 200);

    // Invalid HH:mm rejected with 422
    const badTime = await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ bot_digest_times: ["25:99"] }),
    });
    assert.equal(badTime.status, 422);

    // >3 slots rejected with 422
    const tooMany = await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({ bot_digest_times: ["08:00", "12:00", "16:00", "20:00"] }),
    });
    assert.equal(tooMany.status, 422);

    // Valid update dedupes & sorts times
    const okUpdate = await request("/api/admin/automation-settings", {
      method: "PUT",
      headers: auth(admin, JSON_HDR),
      body: JSON.stringify({
        bot_dispatch_notify_mode: "batched_digest",
        bot_emergency_instant_push: true,
        bot_digest_times: ["16:30", "08:30", "08:30"],
        bot_digest_weekdays: [1, 2, 3, 4, 5],
        ai_site_rules_text: "2F 潔淨室預設派陳工程師",
      }),
    });
    assert.equal(okUpdate.status, 200);
    const updated = (await okUpdate.json()).data;
    assert.deepEqual(updated.bot_digest_times, ["08:30", "16:30"]);
    assert.equal(updated.ai_site_rules_text, "2F 潔淨室預設派陳工程師");

    createCase("em-normal", "eng_1", "new");
    createCase("em-urgent", "eng_1", "new");
    db.prepare("UPDATE cases SET is_emergency = 0 WHERE id = 'em-normal'").run();
    db.prepare("UPDATE cases SET is_emergency = 1 WHERE id = 'em-urgent'").run();

    // Bind eng_1 and eng_2 (eng_2 has 0 actionable cases -> zero-noise)
    db.prepare("INSERT INTO user_channels (user_id, channel, address, digest_frequency, created_at, updated_at) VALUES ('eng_2', 'telegram', '222', 'daily', '2026-12-01 00:00:00', '2026-12-01 00:00:00')").run();

    const script = `
      import assert from 'node:assert/strict';
      import { db } from './src/db.ts';
      import { registerChannelAdapter } from './src/services/channelAdapter.ts';
      import { runScheduledDigestTick, shouldPushDispatchImmediately } from './src/services/digestSchedulerService.ts';
      import { runDailyDigestForActor } from './src/services/eventEngineService.ts';

      const sent = [];
      registerChannelAdapter({
        platform: 'telegram',
        isConfigured: () => true,
        sendCard: async (targetId, card) => {
          sent.push({ targetId, title: card.title });
          return { ok: true, externalMessageId: 'm_' + sent.length };
        },
        sendText: async () => ({ ok: true }),
        answerCallback: async () => {},
        verifyWebhook: () => true,
        parseWebhook: () => [],
      });

      // Emergency bypass check
      assert.equal(shouldPushDispatchImmediately(false), false);
      assert.equal(shouldPushDispatchImmediately(true), true);

      // Zero-noise check: eng_2 has 0 actionable cases
      const zeroRes = await runDailyDigestForActor({ actor: 'eng_2', role: 'engineer', external: false, display_name: 'Eng 2' });
      assert.equal(zeroRes.digest_count, 0);
      assert.equal(zeroRes.pushed, false);
      assert.equal(sent.length, 0);

      // Scheduler dedupe check: 2026-12-28 is Monday (weekday 1), 08:30 Asia/Taipei = 00:30 UTC
      const monday0830 = new Date('2026-12-28T00:30:00Z');
      const tick1 = await runScheduledDigestTick(monday0830);
      assert.equal(tick1.triggered, true);
      assert.equal(tick1.slot, '2026-12-28 08:30');
      const tick2 = await runScheduledDigestTick(monday0830);
      assert.equal(tick2.triggered, false);

      console.log('AUTOMATION_SCHED_OK');
    `;
    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(stdout, /AUTOMATION_SCHED_OK/);
  });
});
