import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

const JSON_HDR = { "content-type": "application/json" };

test("pdf reports: single-case PDF returns valid PDF bytes and respects mode defaults", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const pm = await login("pm");
    createCase("pdf-case-1", "eng_1", "internally_closed");
    db.prepare("UPDATE cases SET visibility = 'shared' WHERE id = ?").run("pdf-case-1");

    const res = await request("/api/reports/case/pdf-case-1/pdf", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({ mode: "closure" }),
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /application\/pdf/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(buf.toString("ascii").includes("%%EOF"));
  });
});

test("pdf reports: reportDataBuilder strips internal data for external roles and adds 4-column closure sign-off", async (t) => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);

  await withServer(t, async ({ createCase, db, databasePath }) => {
    createCase("pdf-sec-1", "eng_1", "internally_closed");
    db.prepare("UPDATE cases SET visibility = 'shared', contractor_user_id = 'contractor_1' WHERE id = ?").run("pdf-sec-1");
    db.prepare(
      "INSERT INTO case_updates (id, case_id, body, visibility, entered_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("u_int", "pdf-sec-1", "SECRET_INTERNAL_PROGRESS", "internal", "eng_1", "2026-12-01 09:00:00", "2026-12-01 09:00:00");
    db.prepare(
      "INSERT INTO case_updates (id, case_id, body, visibility, entered_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("u_pub", "pdf-sec-1", "VISIBLE_PUBLIC_PROGRESS", "shared", "eng_1", "2026-12-01 10:00:00", "2026-12-01 10:00:00");
    db.prepare(
      "INSERT INTO case_comments (id, case_id, author_id, visibility, body, mentions_json, created_at) VALUES (?, ?, ?, ?, ?, '[]', ?)",
    ).run("c_int", "pdf-sec-1", "pm", "internal", "SECRET_INTERNAL_COMMENT", "2026-12-01 11:00:00");
    db.prepare(
      "INSERT INTO case_comments (id, case_id, author_id, visibility, body, mentions_json, created_at) VALUES (?, ?, ?, ?, ?, '[]', ?)",
    ).run("c_pub", "pdf-sec-1", "pm", "public", "VISIBLE_PUBLIC_COMMENT", "2026-12-01 12:00:00");
    db.prepare(
      "INSERT INTO audit_logs (id, actor_id, entity_type, entity_id, action, old_value, new_value, occurred_at, created_at) VALUES (?, 'pm', 'case', ?, 'status_change', 'processing', 'internally_closed', '2026-12-01 13:00:00', '2026-12-01 13:00:00')",
    ).run("al_pdf_1", "pdf-sec-1");

    const script = `
      import { buildCaseReportData } from './src/services/reportDataBuilder.ts';
      import { renderCaseReportHtml } from './src/services/pdfRenderer.ts';
      const actor = { actor: 'contractor_1', role: 'contractor', external: false, display_name: '林承攬' };
      const data = buildCaseReportData('pdf-sec-1', { mode: 'closure', sections: { publicComments: true, auditLogs: true } }, actor);
      const html = renderCaseReportHtml(data);
      console.log(JSON.stringify({ data, html }));
    `;
    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "test", DATABASE_PATH: databasePath },
    });
    const { data: extData, html } = JSON.parse(stdout);

    assert.equal(extData.public_progress.length, 1);
    assert.equal(extData.public_progress[0].body, "VISIBLE_PUBLIC_PROGRESS");
    assert.equal(extData.public_comments.length, 1);
    assert.equal(extData.public_comments[0].body, "VISIBLE_PUBLIC_COMMENT");
    assert.equal(extData.audit_logs.length, 0);
    assert.deepEqual(extData.sign_off_roles, ["提報工程師", "乙方承攬商", "內部主管", "甲方業主"]);

    assert.ok(!html.includes("SECRET_INTERNAL_PROGRESS"));
    assert.ok(!html.includes("SECRET_INTERNAL_COMMENT"));
    assert.ok(html.includes("VISIBLE_PUBLIC_PROGRESS"));
    assert.ok(html.includes("VISIBLE_PUBLIC_COMMENT"));
    assert.ok(html.includes("提報工程師"));
    assert.ok(html.includes("乙方承攬商"));
    assert.ok(html.includes("內部主管"));
    assert.ok(html.includes("甲方業主"));
  });
});

test("pdf reports: weekly PDF validates accessPolicy for every case_id and rejects mixed unauthorized IDs with 403", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, db }) => {
    const pm = await login("pm");
    const contractor = await login("contractor_1");

    createCase("pdf-wk-1", "eng_1", "processing");
    createCase("pdf-wk-2", "eng_1", "processing");
    db.prepare("UPDATE cases SET visibility = 'shared', contractor_user_id = 'contractor_1' WHERE id = ?").run("pdf-wk-1");
    db.prepare("UPDATE cases SET visibility = 'internal', contractor_user_id = NULL WHERE id = ?").run("pdf-wk-2");

    // Contractor can export pdf-wk-1 alone
    const okRes = await request("/api/reports/weekly/pdf", {
      method: "POST",
      headers: auth(contractor, JSON_HDR),
      body: JSON.stringify({ case_ids: ["pdf-wk-1"] }),
    });
    assert.equal(okRes.status, 200);
    assert.match(okRes.headers.get("content-type") ?? "", /application\/pdf/);

    // Contractor including unauthorized pdf-wk-2 gets 403
    const deniedRes = await request("/api/reports/weekly/pdf", {
      method: "POST",
      headers: auth(contractor, JSON_HDR),
      body: JSON.stringify({ case_ids: ["pdf-wk-1", "pdf-wk-2"] }),
    });
    assert.equal(deniedRes.status, 403);

    // PM can export both
    const pmRes = await request("/api/reports/weekly/pdf", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({ case_ids: ["pdf-wk-1", "pdf-wk-2"] }),
    });
    assert.equal(pmRes.status, 200);
  });
});

test("pdf renderer queue: caps concurrent jobs at maxConcurrent (2)", async () => {
  const { createPdfRenderQueue } = await import("../src/services/pdfRenderer.js");
  const queue = createPdfRenderQueue(2, 10);
  let active = 0;
  let maxSeen = 0;

  await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      queue.enqueue(async () => {
        active += 1;
        maxSeen = Math.max(maxSeen, active);
        await new Promise((r) => setTimeout(r, 25));
        active -= 1;
        return i;
      }),
    ),
  );
  assert.equal(maxSeen, 2);
  assert.equal(queue.getStats().active, 0);
  assert.equal(queue.getStats().pending, 0);
});
