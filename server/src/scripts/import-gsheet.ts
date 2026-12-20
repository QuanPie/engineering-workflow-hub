/**
 * Google Sheet (C212標台南車站地下化工程_缺失總表) 資料匯入腳本
 *
 * 使用方式：
 *   npx tsx src/scripts/import-gsheet.ts --dir ./import-data --tenant-id t_demo --project-id p_demo
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { db } from "../db.js";
import { taipeiToday } from "../lib/activity.js";

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--") && i + 1 < argv.length) {
      args[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return args;
}

function parseSimpleTsv(filePath: string): Record<string, string>[] {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8").replace(/\r\n/g, "\n").trim();
  if (!raw) return [];
  const lines = raw.split("\n");
  const headers = lines[0].split("\t").map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split("\t");
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = (cols[idx] ?? "").trim();
    });
    rows.push(row);
  }
  return rows;
}

function normalizeDate(val: string | undefined): string | null {
  if (!val) return null;
  const m = val.trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!m) return val.trim() || null;
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const dataDir = args.dir ?? join(process.cwd(), "import-data");
  const tenantId = args["tenant-id"] ?? "t_demo";
  const projectId = args["project-id"] ?? "p_demo";

  // 確保舊版 app.db 已補上 default_engineer_id 欄位
  try {
    db.exec(`ALTER TABLE project_parties ADD COLUMN default_engineer_id TEXT`);
  } catch {
    // 欄位已存在則略過
  }

  // 確保 Tenant 與 Project 存在
  db.prepare(`INSERT OR IGNORE INTO tenants (id, name) VALUES (?, ?)`).run(
    tenantId,
    "預設租戶"
  );
  db.prepare(
    `INSERT OR IGNORE INTO projects (id, tenant_id, name, code) VALUES (?, ?, ?, ?)`
  ).run(projectId, tenantId, "C212標台南車站地下化工程", "C212");

  // 1. 匯入 tblRoom -> locations
  const roomRows = parseSimpleTsv(join(dataDir, "tblRoom.tsv"));
  const locationByCode = new Map<string, string>();
  const insertLoc = db.prepare(
    `INSERT OR IGNORE INTO locations (id, project_id, drawing_code, name, location_type)
     VALUES (?, ?, ?, ?, 'space')`
  );

  for (const r of roomRows) {
    const code = r["room_num"];
    const name = r["room_name"];
    if (!code && !name) continue;
    const existing = db
      .prepare(`SELECT id FROM locations WHERE project_id = ? AND drawing_code = ?`)
      .get(projectId, code) as { id: string } | undefined;
    const locId = existing?.id ?? randomUUID();
    if (!existing) {
      insertLoc.run(locId, projectId, code || null, name || code);
    }
    if (code) locationByCode.set(code, locId);
  }
  console.log(`已處理 tblRoom: ${roomRows.length} 筆`);

  // 2. 匯入 tblVendor -> organizations, persons, project_parties, project_contacts
  const vendorRows = parseSimpleTsv(join(dataDir, "tblVendor.tsv"));
  for (const v of vendorRows) {
    const vendorName = v["廠商"];
    if (!vendorName) continue;

    const orgId = randomUUID();
    db.prepare(`INSERT OR IGNORE INTO organizations (id, name) VALUES (?, ?)`).run(
      orgId,
      vendorName
    );

    const engineerName = v["巨漢工程師"];
    let engineerPersonId: string | null = null;
    if (engineerName) {
      engineerPersonId = randomUUID();
      db.prepare(`INSERT INTO persons (id, name, title) VALUES (?, ?, ?)`).run(
        engineerPersonId,
        engineerName,
        "巨漢工程師"
      );
    }

    const partyId = randomUUID();
    db.prepare(
      `INSERT INTO project_parties (id, project_id, organization_id, party_role, default_engineer_id)
       VALUES (?, ?, ?, 'contractor', ?)`
    ).run(partyId, projectId, orgId, engineerPersonId);

    const contacts: Array<[string, string]> = [
      [v["廠商負責人"], "廠商負責人"],
      [v["現場廠商負責人"], "現場廠商負責人"],
    ];
    for (const [personName, title] of contacts) {
      if (!personName) continue;
      const pId = randomUUID();
      db.prepare(`INSERT INTO persons (id, organization_id, name, title) VALUES (?, ?, ?, ?)`).run(
        pId,
        orgId,
        personName,
        title
      );
      db.prepare(
        `INSERT INTO project_contacts (id, project_id, person_id, party_id, title)
         VALUES (?, ?, ?, ?, ?)`
      ).run(randomUUID(), projectId, pId, partyId, title);
    }
  }
  console.log(`已處理 tblVendor: ${vendorRows.length} 筆`);

  // 3. 匯入 缺失追蹤總表 -> source_batches, cases, case_locations
  const casesPath = join(dataDir, "cases.tsv");
  if (!existsSync(casesPath)) {
    console.log("找不到 cases.tsv，略過案件匯入");
    return;
  }

  const rawLines = readFileSync(casesPath, "utf8").replace(/\r\n/g, "\n").split("\n");
  const dataLines = rawLines.filter((l) => /^\d{8}-/.test(l.trim()));

  const batchId = randomUUID();
  if (dataLines.length > 0) {
    db.prepare(
      `INSERT INTO source_batches (id, project_id, channel, reference) VALUES (?, ?, '文件', 'Google Sheet 匯入')`
    ).run(batchId, projectId);
  }

  const insertCase = db.prepare(
    `INSERT INTO cases (
      id, tenant_id, case_no, case_type, description, improvement_method, remark,
      status, source_batch_id, location_detail, reported_at, due_date,
      submitted_at, externally_closed_at, responsible_engineer_id
    ) VALUES (?, ?, ?, 'missing', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let inserted = 0;
  for (const line of dataLines) {
    const cols = line.split("\t").map((s) => s.trim());
    const caseNo = cols[0];
    if (!caseNo) continue;

    const existing = db
      .prepare(`SELECT id FROM cases WHERE tenant_id = ? AND case_no = ?`)
      .get(tenantId, caseNo) as { id: string } | undefined;
    if (existing) continue;

    const roomCode = cols[1] || "";
    const roomName = cols[2] || "";
    const desc = cols[3] || roomName || caseNo;
    const remark = cols[4] || null;
    const method = cols[5] || null;
    const rawEngineer = cols[7] || "";
    const engineerId =
      rawEngineer && !rawEngineer.includes("若無廠商資料") ? rawEngineer : null;
    const reportedAt = normalizeDate(cols[9]) ?? taipeiToday();
    const dueDate = normalizeDate(cols[10]);
    const submittedAt = normalizeDate(cols[11]);
    const closedAt = normalizeDate(cols[12]);
    const isClosed = (cols[13] || "").toUpperCase() === "Y";
    const status = isClosed ? "externally_closed" : "processing";

    const caseId = randomUUID();
    const locId = locationByCode.get(roomCode);
    const locationDetail = !locId && roomCode ? `區域: ${roomCode} ${roomName}`.trim() : null;

    insertCase.run(
      caseId,
      tenantId,
      caseNo,
      desc,
      method,
      remark,
      status,
      batchId,
      locationDetail,
      reportedAt,
      dueDate,
      submittedAt,
      closedAt,
      engineerId
    );

    if (locId) {
      db.prepare(
        `INSERT INTO case_locations (case_id, location_id, is_primary) VALUES (?, ?, 1)`
      ).run(caseId, locId);
    }
    inserted++;
  }
  console.log(`已匯入 cases: ${inserted} 筆（總資料列 ${dataLines.length} 筆）`);
}

main();
