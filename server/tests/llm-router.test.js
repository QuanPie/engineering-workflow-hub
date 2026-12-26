import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { withServer } from "./test-helper.js";

const execFileAsync = promisify(execFile);

test("llm-router: local_only guard, non-retryable 400/403, 503 retry, and abort logging", async (t) => {
  await withServer(t, async ({ databasePath, uploadDir }) => {
    const script = `
      import assert from 'node:assert/strict';
      import { db } from './src/db.ts';
      import { completeSingleShot } from './src/services/llmRouterService.ts';

      process.env.OPENAI_API_KEY = 'sk-test-1234567890';
      process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
      process.env.OLLAMA_MODEL = 'llama3.2';

      // Enable local_only guard
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_local_only', 'true')").run();

      // 1. Cloud provider must be blocked (403) and logged as blocked
      let fetchCalls = 0;
      globalThis.fetch = async () => {
        fetchCalls += 1;
        return new Response(JSON.stringify({ message: { content: '{"ok":true}' } }), { status: 200 });
      };

      await assert.rejects(
        () => completeSingleShot({
          actorId: 'admin',
          feature: 'sandbox',
          systemPrompt: 'sys',
          userPrompt: 'hi',
          providerOverride: 'openai',
        }),
        (err) => err.status === 403 && err.code === 'local_only_blocked',
      );
      assert.equal(fetchCalls, 0);

      // Local provider (ollama) must be allowed
      const localRes = await completeSingleShot({
        actorId: 'admin',
        feature: 'sandbox',
        systemPrompt: 'sys',
        userPrompt: 'hi',
        providerOverride: 'ollama',
        jsonMode: true,
      });
      assert.equal(localRes.provider, 'ollama');
      assert.equal(localRes.text, '{"ok":true}');
      assert.equal(fetchCalls, 1);

      // Disable local_only to test cloud retry behavior
      db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('ai_local_only', 'false')").run();

      // 2. 400 and 403 must NOT retry
      for (const code of [400, 403]) {
        fetchCalls = 0;
        globalThis.fetch = async () => {
          fetchCalls += 1;
          return new Response(JSON.stringify({ error: { message: 'bad ' + code } }), { status: code });
        };
        await assert.rejects(() => completeSingleShot({
          actorId: 'admin',
          feature: 'sandbox',
          systemPrompt: 'sys',
          userPrompt: 'hi',
          providerOverride: 'openai',
        }));
        assert.equal(fetchCalls, 1, 'HTTP ' + code + ' should not retry');
      }

      // 3. 503 must retry once and succeed on 2nd attempt
      fetchCalls = 0;
      globalThis.fetch = async () => {
        fetchCalls += 1;
        if (fetchCalls === 1) {
          return new Response(JSON.stringify({ error: { message: 'unavailable' } }), { status: 503 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: 'recovered' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 });
      };
      const retryRes = await completeSingleShot({
        actorId: 'admin',
        feature: 'sandbox',
        systemPrompt: 'sys',
        userPrompt: 'hi',
        providerOverride: 'openai',
      });
      assert.equal(fetchCalls, 2);
      assert.equal(retryRes.text, 'recovered');

      // 4. Caller abort logs status='aborted'
      const ac = new AbortController();
      ac.abort();
      await assert.rejects(
        () => completeSingleShot({
          actorId: 'admin',
          feature: 'sandbox',
          systemPrompt: 'sys',
          userPrompt: 'hi',
          providerOverride: 'ollama',
          signal: ac.signal,
        }),
        (err) => err.code === 'client_aborted',
      );

      const statuses = db.prepare("SELECT status FROM ai_call_logs ORDER BY rowid").all().map((r) => r.status);
      assert.ok(statuses.includes('blocked'), 'expected blocked status in ai_call_logs');
      assert.ok(statuses.includes('ok'), 'expected ok status in ai_call_logs');
      assert.ok(statuses.includes('error'), 'expected error status in ai_call_logs');
      assert.ok(statuses.includes('aborted'), 'expected aborted status in ai_call_logs');
      console.log('LLM_ROUTER_OK');
    `;

    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(stdout, /LLM_ROUTER_OK/);
  });
});
