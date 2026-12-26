import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { withServer } from "./test-helper.js";

const execFileAsync = promisify(execFile);
const JSON_HDR = { "content-type": "application/json" };

test("micro-ai: RBAC, MIME/size validation, and strict taxonomy allowlist", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, databasePath, uploadDir }) => {
    const eng1 = await login("eng_1");
    const contractor = await login("contractor_1");
    createCase("mai-c1", "eng_1", "new");

    const tinyPngB64 = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
      0xae, 0x42, 0x60, 0x82,
    ]).toString("base64");

    // 1. contractor denied /api/ai/analyze-photo (403)
    const ctrRes = await request("/api/ai/analyze-photo", {
      method: "POST",
      headers: auth(contractor, JSON_HDR),
      body: JSON.stringify({ image_base64: tinyPngB64, mime_type: "image/png" }),
    });
    assert.equal(ctrRes.status, 403);

    // 2. engineer denied /api/ai/suggest-case-fields (403)
    const engSuggest = await request("/api/ai/suggest-case-fields", {
      method: "POST",
      headers: auth(eng1, JSON_HDR),
      body: JSON.stringify({ case_id: "mai-c1" }),
    });
    assert.equal(engSuggest.status, 403);

    // 3. Invalid MIME rejected (422)
    const badMime = await request("/api/ai/analyze-photo", {
      method: "POST",
      headers: auth(eng1, JSON_HDR),
      body: JSON.stringify({ image_base64: Buffer.from("not an image").toString("base64"), mime_type: "image/png" }),
    });
    assert.equal(badMime.status, 422);

    // 4. Regression: PM calling /api/ai/suggest-case-fields with include_photo: true must not fail with SQL error
    const pm = await login("pm");
    const pmSuggest = await request("/api/ai/suggest-case-fields", {
      method: "POST",
      headers: auth(pm, JSON_HDR),
      body: JSON.stringify({ case_id: "mai-c1", include_photo: true }),
    });
    assert.notEqual(pmSuggest.status, 500);
    const pmSuggestText = await pmSuggest.text();
    assert.equal(pmSuggestText.includes("mime_type"), false);

    // 5. Taxonomy allowlist normalization & invalid value nulling
    const script = `
      import assert from 'node:assert/strict';
      import { validateTaxonomyValue, validatePriorityValue } from './src/lib/taxonomy.ts';
      assert.equal(validateTaxonomyValue('trade', '空調'), '空調');
      assert.equal(validateTaxonomyValue('trade', 'INVALID_TRADE'), null);
      assert.equal(validateTaxonomyValue('symptom', '漏水'), '漏水');
      assert.equal(validateTaxonomyValue('symptom', 'UNKNOWN_SYM'), null);
      assert.equal(validatePriorityValue('URGENT'), 'urgent');
      assert.equal(validatePriorityValue('critical'), null);
      console.log('TAXONOMY_OK');
    `;
    const { stdout } = await execFileAsync(process.execPath, ["--import", "tsx", "-e", script], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(stdout, /TAXONOMY_OK/);

    // 6. Server-side image compression before AI Vision call (2000x1500 PNG -> <= 768x768 JPEG)
    const compressScript = `
      import assert from 'node:assert/strict';
      import sharp from 'sharp';
      import { compressImageForAi, AI_IMAGE_MAX_DIM } from './src/lib/imageCompress.ts';
      const bigPng = await sharp({
        create: { width: 2000, height: 1500, channels: 3, background: { r: 120, g: 160, b: 200 } },
      }).png().toBuffer();
      const out = await compressImageForAi(bigPng, 'image/png');
      assert.equal(out.mimeType, 'image/jpeg');
      assert.ok(out.bytes < bigPng.length, 'expected compressed JPEG smaller than input PNG');
      const meta = await sharp(Buffer.from(out.base64, 'base64')).metadata();
      assert.ok((meta.width ?? 0) <= AI_IMAGE_MAX_DIM && (meta.height ?? 0) <= AI_IMAGE_MAX_DIM);
      console.log('COMPRESS_OK');
    `;
    const compRes = await execFileAsync(process.execPath, ["--import", "tsx", "-e", compressScript], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: databasePath, UPLOAD_DIR: uploadDir, NODE_ENV: "test" },
    });
    assert.match(compRes.stdout, /COMPRESS_OK/);
  });
});
