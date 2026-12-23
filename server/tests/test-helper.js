import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

const TEST_SEED_PASSWORD = process.env.SEED_PASSWORD ?? "test-seed-pass";

export async function withServer(_t, run, { loginRateLimit = 20 } = {}) {
  const tempDir = await mkdtemp(join(tmpdir(), "w3-guardrails-"));
  const databasePath = join(tempDir, "test.db");
  const uploadDir = join(tempDir, "uploads");
  await mkdir(uploadDir);
  const boot = `import { createApp } from './src/index.ts';\nconst app=createApp();\napp.set('trust proxy','loopback');\nconst server=app.listen(0,'127.0.0.1',()=>console.log('TEST_PORT='+server.address().port));`;
  const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", boot], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "test",
      SKIP_SERVER_LISTEN: "1",
      SEED_PASSWORD: TEST_SEED_PASSWORD,
      DATABASE_PATH: databasePath,
      UPLOAD_DIR: uploadDir,
      API_RATE_LIMIT: "300",
      LOGIN_RATE_LIMIT: String(loginRateLimit),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  let db;
  child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
  try {
    let port;
    for (let i = 0; i < 100 && !port; i += 1) {
      const match = stdout.match(/TEST_PORT=(\d+)/);
      if (match) port = Number(match[1]);
      else if (child.exitCode !== null) throw new Error(`Test server exited ${child.exitCode}: ${stderr}`);
      else await delay(50);
    }
    assert.ok(port, `Test server did not start: ${stderr}`);
    db = new DatabaseSync(databasePath);
    const baseUrl = `http://127.0.0.1:${port}`;
    const request = (path, options = {}) => fetch(`${baseUrl}${path}`, options);
    let loginIp = 1;
    const login = async (actorId) => {
      const response = await request("/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `198.51.100.${loginIp++}`,
        },
        body: JSON.stringify({ actor_id: actorId, password: TEST_SEED_PASSWORD }),
      });
      if (response.status !== 200) {
        const body = await response.text();
        assert.equal(response.status, 200, `Login failed for ${actorId}: ${body}`);
      }
      return (await response.json()).data.token;
    };
    const auth = (token, extra = {}) => ({ ...extra, authorization: `Bearer ${token}` });
    const createCase = (id, engineerId, status = "new") => {
      db.prepare(`INSERT INTO cases (id, tenant_id, case_no, description, status, responsible_engineer_id, entered_by)
                  VALUES (?, 't_demo', ?, ?, ?, ?, 'pm')`).run(id, id, `fixture ${id}`, status, engineerId);
    };
    await run({ db, request, login, auth, createCase, uploadDir, databasePath });
  } finally {
    db?.close();
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await Promise.race([
        new Promise((resolve) => child.once("exit", resolve)),
        delay(3000),
      ]);
    }
    await rm(tempDir, { recursive: true, force: true });
  }
}

export async function insertEvidence(db, uploadDir, { id, caseId, uploadedBy = "pm", phase = "before" }) {
  const filename = `${id}.txt`;
  await writeFile(join(uploadDir, filename), `contents for ${id}`);
  db.prepare(`INSERT INTO evidences (id, project_id, storage_path, uploaded_by, voided)
              VALUES (?, 't_demo', ?, ?, 0)`).run(id, `/uploads/${filename}`, uploadedBy);
  db.prepare(`INSERT INTO evidence_links (evidence_id, target_type, target_id, phase)
              VALUES (?, 'case', ?, ?)`).run(id, caseId, phase);
  return readFile(join(uploadDir, filename));
}
