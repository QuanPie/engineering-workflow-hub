import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { withServer } from "./test-helper.js";

function buildJpegWithExifDateTime(exifDateTimeStr) {
  const dtBytes = Buffer.from(`${exifDateTimeStr}\0`, "ascii");
  const tiff = Buffer.alloc(44 + dtBytes.length);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(0x002a, 2);
  tiff.writeUInt32LE(8, 4);

  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8769, 10);
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt32LE(0, 22);

  tiff.writeUInt16LE(1, 26);
  tiff.writeUInt16LE(0x9003, 28);
  tiff.writeUInt16LE(2, 30);
  tiff.writeUInt32LE(dtBytes.length, 32);
  tiff.writeUInt32LE(44, 36);
  tiff.writeUInt32LE(0, 40);

  dtBytes.copy(tiff, 44);

  const exifHeader = Buffer.from("Exif\0\0", "ascii");
  const app1Payload = Buffer.concat([exifHeader, tiff]);
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(app1Payload.length + 2, 0);

  const soi = Buffer.from([0xff, 0xd8]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), app1Len, app1Payload]);
  const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, app1, sof0, eoi]);
}

function buildPng(width, height) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = 6;
  return buf;
}

test("whiteboard upload: extracts EXIF DateTimeOriginal, locks metadata against spoofing, and falls back to upload time", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase }) => {
    const eng1 = await login("eng_1");
    createCase("wb-case-exif", "eng_1", "processing");

    const origJpeg = buildJpegWithExifDateTime("2026:11:15 09:42:18");
    const wmPng = buildPng(100, 120);

    const form = new FormData();
    form.set("case_id", "wb-case-exif");
    form.set("phase", "before");
    form.set("original_file", new Blob([origJpeg], { type: "image/jpeg" }), "orig.jpg");
    form.set("watermarked_file", new Blob([wmPng], { type: "image/png" }), "wm.png");
    form.set("board_location", "B1 機房");
    form.set("board_summary", "管線滲水");
    form.set("board_metadata", JSON.stringify({
      projectName: "HACKED",
      reporter: "spoof_user",
      capturedAt: "1999-01-01 00:00:00",
      capturedAtSource: "upload",
      location: "ignored-override",
    }));

    const res = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(eng1),
      body: form,
    });
    assert.equal(res.status, 201, await res.clone().text());
    const data = (await res.json()).data;

    assert.equal(data.board_metadata.capturedAt, "2026-11-15 09:42:18");
    assert.equal(data.board_metadata.capturedAtSource, "exif");
    assert.equal(data.board_metadata.reporter, "eng_1");
    assert.notEqual(data.board_metadata.projectName, "HACKED");
    assert.equal(data.board_metadata.location, "B1 機房");
    assert.equal(data.board_metadata.summary, "管線滲水");
    assert.notEqual(data.original_file_path, data.watermarked_file_path);

    const formNoExif = new FormData();
    formNoExif.set("case_id", "wb-case-exif");
    formNoExif.set("phase", "after");
    formNoExif.set("file", new Blob([buildPng(10, 10)], { type: "image/png" }), "noexif.png");
    const res2 = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(eng1),
      body: formNoExif,
    });
    assert.equal(res2.status, 201);
    const data2 = (await res2.json()).data;
    assert.equal(data2.board_metadata.capturedAtSource, "upload");
    assert.equal(data2.board_metadata.reporter, "eng_1");
  });
});

test("whiteboard upload: rejects images exceeding 1920px longest edge and leaves zero orphan files", async (t) => {
  await withServer(t, async ({ request, login, auth, createCase, uploadDir }) => {
    const eng1 = await login("eng_1");
    createCase("wb-case-oversize", "eng_1", "processing");

    const form = new FormData();
    form.set("case_id", "wb-case-oversize");
    form.set("phase", "before");
    form.set("file", new Blob([buildPng(2048, 1000)], { type: "image/png" }), "huge.png");

    const res = await request("/api/evidence/upload", {
      method: "POST",
      headers: auth(eng1),
      body: form,
    });
    assert.equal(res.status, 422);
    assert.equal((await res.json()).error, "image_dimensions_exceeded");
    assert.equal(readdirSync(uploadDir).length, 0, "oversized temp file must be cleaned up");
  });
});

test("whiteboard re-edit: preserves original/locked metadata, streams variants with auth, logs audit, and locks closed cases", async (t) => {
  await withServer(t, async ({ db, request, login, auth, createCase }) => {
    const pm = await login("pm");
    const eng1 = await login("eng_1");
    const eng2 = await login("eng_2");
    createCase("wb-case-reedit", "eng_1", "processing");

    const origJpeg = buildJpegWithExifDateTime("2026:12:01 14:20:05");
    const wmV1 = buildPng(80, 100);
    const wmV2 = buildPng(90, 110);

    const form = new FormData();
    form.set("case_id", "wb-case-reedit");
    form.set("phase", "before");
    form.set("original_file", new Blob([origJpeg], { type: "image/jpeg" }), "orig.jpg");
    form.set("watermarked_file", new Blob([wmV1], { type: "image/png" }), "wm_v1.png");
    form.set("board_location", "B1 機房");
    form.set("board_summary", "初始說明");

    const upRes = await request("/api/evidence/upload", { method: "POST", headers: auth(eng1), body: form });
    assert.equal(upRes.status, 201);
    const up = (await upRes.json()).data;

    assert.equal((await request(`/api/evidence/${up.evidence_id}/file`)).status, 401);
    assert.equal((await request(`/api/evidence/${up.evidence_id}/file?variant=original`, { headers: auth(eng2) })).status, 404);
    const origBytes = Buffer.from(
      await (await request(`/api/evidence/${up.evidence_id}/file?variant=original`, { headers: auth(eng1) })).arrayBuffer(),
    );
    assert.deepEqual(origBytes, origJpeg);

    const wmV1Bytes = Buffer.from(
      await (await request(`/api/evidence/${up.evidence_id}/file`, { headers: auth(eng1) })).arrayBuffer(),
    );
    assert.deepEqual(wmV1Bytes, wmV1);

    const badForm = new FormData();
    badForm.set("watermarked_file", new Blob([wmV2], { type: "image/png" }), "wm_v2.png");
    badForm.set("location", "hacked");
    assert.equal(
      (await request(`/api/evidence/${up.evidence_id}/whiteboard`, { method: "PUT", headers: auth(eng2), body: badForm })).status,
      403,
    );

    const editForm = new FormData();
    editForm.set("watermarked_file", new Blob([wmV2], { type: "image/png" }), "wm_v2.png");
    editForm.set("location", "B1 東側機房");
    editForm.set("summary", "已完成止漏前標記");
    editForm.set("reporter", "hacker");
    editForm.set("capturedAt", "2000-01-01 00:00:00");
    editForm.set("projectName", "FAKE");

    const editRes = await request(`/api/evidence/${up.evidence_id}/whiteboard`, {
      method: "PUT",
      headers: auth(pm),
      body: editForm,
    });
    assert.equal(editRes.status, 200, await editRes.clone().text());
    const edited = (await editRes.json()).data;

    assert.equal(edited.board_metadata.location, "B1 東側機房");
    assert.equal(edited.board_metadata.summary, "已完成止漏前標記");
    assert.equal(edited.board_metadata.projectName, up.board_metadata.projectName);
    assert.equal(edited.board_metadata.reporter, "eng_1");
    assert.equal(edited.board_metadata.capturedAt, "2026-12-01 14:20:05");
    assert.equal(edited.board_metadata.capturedAtSource, "exif");
    assert.equal(edited.original_file_path, up.original_file_path);

    const wmV2Bytes = Buffer.from(
      await (await request(`/api/evidence/${up.evidence_id}/file`, { headers: auth(eng1) })).arrayBuffer(),
    );
    assert.deepEqual(wmV2Bytes, wmV2);
    const origAfterBytes = Buffer.from(
      await (await request(`/api/evidence/${up.evidence_id}/file?variant=original`, { headers: auth(eng1) })).arrayBuffer(),
    );
    assert.deepEqual(origAfterBytes, origJpeg);

    const auditRow = db
      .prepare("SELECT action, actor_id FROM audit_logs WHERE entity_type = 'evidence' AND entity_id = ? AND action = 'evidence_whiteboard_edit'")
      .get("wb-case-reedit");
    assert.ok(auditRow, "audit log for whiteboard edit must exist");
    assert.equal(auditRow.actor_id, "pm");

    db.prepare("UPDATE cases SET status = 'externally_closed' WHERE id = 'wb-case-reedit'").run();
    const lockedForm = new FormData();
    lockedForm.set("watermarked_file", new Blob([wmV2], { type: "image/png" }), "wm_v3.png");
    lockedForm.set("location", "locked");
    const lockedRes = await request(`/api/evidence/${up.evidence_id}/whiteboard`, {
      method: "PUT",
      headers: auth(pm),
      body: lockedForm,
    });
    assert.equal(lockedRes.status, 409);
    assert.equal((await lockedRes.json()).error, "case_locked");
  });
});
