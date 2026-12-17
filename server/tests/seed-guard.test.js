import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

test("F-01: production startup fails fast when SEED_PASSWORD is not set", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "f01-prod-nopass-"));
  const databasePath = join(tempDir, "test.db");
  const uploadDir = join(tempDir, "uploads");
  await mkdir(uploadDir);

  try {
    const env = {
      ...process.env,
      NODE_ENV: "production",
      SKIP_SERVER_LISTEN: "1",
      DATABASE_PATH: databasePath,
      UPLOAD_DIR: uploadDir,
    };
    delete env.SEED_PASSWORD;

    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", "import './src/index.ts';"],
      { cwd: process.cwd(), env, encoding: "utf8" },
    );

    assert.notEqual(result.status, 0, "Expected production startup without SEED_PASSWORD to fail");
    assert.match(result.stderr, /SEED_PASSWORD/i, "Expected clear error message mentioning SEED_PASSWORD");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("F-01: production startup with SEED_PASSWORD does not auto-seed demo users", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "f01-prod-noseed-"));
  const databasePath = join(tempDir, "test.db");
  const uploadDir = join(tempDir, "uploads");
  await mkdir(uploadDir);

  try {
    const env = {
      ...process.env,
      NODE_ENV: "production",
      SKIP_SERVER_LISTEN: "1",
      SEED_PASSWORD: "StrongProdPassword!123",
      DATABASE_PATH: databasePath,
      UPLOAD_DIR: uploadDir,
    };

    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", "import './src/index.ts';"],
      { cwd: process.cwd(), env, encoding: "utf8" },
    );

    assert.equal(result.status, 0, `Expected startup to succeed, got stderr: ${result.stderr}`);

    const db = new DatabaseSync(databasePath);
    try {
      const row = db.prepare("SELECT COUNT(*) AS cnt FROM users").get();
      assert.equal(row.cnt, 0, "Expected no demo users to be seeded in production");
    } finally {
      db.close();
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
