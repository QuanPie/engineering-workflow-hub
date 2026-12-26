#!/usr/bin/env node
// accept-static: heuristic, regex-based acceptance checks. Output is a list to explain, not a verdict.
// Usage: node scripts/accept-static.mjs [--root <dir>] [--routes]
// Waive one line: add `// accept-allow: <ID> <reason>` on the same or previous line.
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
const root = path.resolve(opt("--root") ?? ".");
const SKIP = new Set(["node_modules", "dist", "build", ".git", "coverage", "data"]);

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|mjs|sql)$/.test(e.name)) files.push(p);
  }
})(root);

const rel = (p) => path.relative(root, p).split(path.sep).join("/");
const src = new Map(files.map((f) => [rel(f), fs.readFileSync(f, "utf8").split("\n")]));
const isTest = (f) => /(^|\/)tests?\//.test(f) || /\.test\.[jt]sx?$/.test(f);
const inServer = (f) => f.startsWith("server/src/");
const inClient = (f) => f.startsWith("client/src/");

const out = [];
function add(id, sev, file, line, msg) {
  const lines = src.get(file);
  if (lines && line > 0) {
    const near = `${lines[line - 1] ?? ""}\n${lines[line - 2] ?? ""}`;
    if (near.includes(`accept-allow: ${id}`)) return;
  }
  out.push({ id, sev, where: line > 0 ? `${file}:${line}` : file, msg });
}
function eachLine(filter, fn) {
  for (const [f, lines] of src) if (filter(f)) lines.forEach((l, i) => fn(f, l, i + 1, lines));
}

// S-01 route auth map
const routes = [];
const PUBLIC = new Set(["/health", "/login", "/me"]);
for (const [f, lines] of src) {
  if (!(f.startsWith("server/src/routes/") || f === "server/src/index.ts")) continue;
  let useLine = Infinity;
  lines.forEach((l, i) => {
    if (/\b(router|app)\.use\(/.test(l) && /require(Actor|Roles)/.test(l) && i < useLine) useLine = i;
  });
  lines.forEach((l, i) => {
    const m = l.match(/\b(router|app)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]*)["'`]/);
    if (!m) return;
    const call = lines.slice(i, i + 3).join(" ");
    let how = "NONE";
    if (/requireActorOrGuestCase/.test(call)) how = "guest-or-actor";
    else if (/require(Actor|Roles)/.test(call)) how = "direct";
    else if (i > useLine) how = "router.use";
    else if (/actorFromRequest\(/.test(lines.slice(i, i + 8).join(" "))) how = "manual";
    routes.push({ f, line: i + 1, method: m[2].toUpperCase(), p: m[3], how });
    const isPublic = [...PUBLIC].some((p) => m[3] === p || m[3].endsWith(p));
    if (how === "NONE" && !isPublic) add("S-01", "FLAG", f, i + 1, `${m[2].toUpperCase()} ${m[3]}: no auth guard found`);
    if (how === "guest-or-actor") add("S-01", "FLAG", f, i + 1, `${m[2].toUpperCase()} ${m[3]}: guest path (see external-entry.md X-07)`);
    if (how === "manual") add("S-01", "INFO", f, i + 1, `${m[2].toUpperCase()} ${m[3]}: manual actor check; verify it rejects anonymous`);
  });
}

// S-02 audit_logs must be append-only
eachLine((f) => /\.(ts|js|mjs)$/.test(f), (f, l, n) => {
  if (/(UPDATE|DELETE\s+FROM)\s+audit_logs/i.test(l)) add("S-02", "FAIL", f, n, "audit_logs must be append-only");
});

// S-03 closed-status sets: where defined, and do they agree?
const sites = [];
eachLine((f) => inServer(f) || inClient(f), (f, l, n) => {
  if (!/externally_closed/.test(l)) return;
  if (!(/new Set\(\s*\[/.test(l) || /\bNOT IN\s*\(/i.test(l) || /\bIN\s*\(/i.test(l))) return;
  const set = [...l.matchAll(/['"]([a-z_]+)['"]/g)].map((m) => m[1]).filter((s) => /^(new|processing|submitted|internally_closed|externally_closed|rejected|merged|voided)$/.test(s));
  if (set.length) sites.push({ f, n, key: [...new Set(set)].sort().join(",") });
});
const distinct = new Set(sites.map((s) => s.key));
if (sites.length > 1) {
  const sev = distinct.size > 1 ? "FLAG" : "INFO";
  for (const s of sites) add("S-03", sev, s.f, s.n, `closed-status set defined here: {${s.key}}${distinct.size > 1 ? " (sets differ: one definition needed)" : " (duplicate definition)"}`);
}

// S-04 seed users / default credentials in production path
eachLine((f) => inServer(f) && !isTest(f), (f, l, n, lines) => {
  if (/\bensureSeed\w*\s*\(/.test(l) && !/function\s+ensureSeed/.test(l)) {
    const ctx = lines.slice(Math.max(0, n - 4), n + 3).join(" ");
    if (!/NODE_ENV|isProd|production/i.test(ctx)) add("S-04", "FAIL", f, n, "seed call without an environment guard");
  }
  if (/SEED_PASSWORD/.test(l) && /\|\|\s*["'`][^"'`]{3,}["'`]/.test(l)) add("S-04", "FAIL", f, n, "default seed password literal");
});

// S-05 UTC date used as "today"
eachLine((f) => (inServer(f) || inClient(f)) && !isTest(f), (f, l, n) => {
  if (/toISOString\(\)\s*\.slice\(\s*0\s*,\s*10\s*\)/.test(l)) add("S-05", "FLAG", f, n, "UTC date; use the single Asia/Taipei helper");
});

// S-06 hardcoded demo tenant
eachLine((f) => (inServer(f) || inClient(f)) && !isTest(f) && f !== "server/src/config.ts", (f, l, n) => {
  if (/["'`]t_demo["'`]/.test(l)) add("S-06", "FLAG", f, n, 'hardcoded "t_demo"');
});

// S-07 any
const anyCount = new Map();
eachLine((f) => /\.(ts|tsx)$/.test(f) && (inServer(f) || inClient(f)), (f, l, n) => {
  if (/(:\s*any\b|\bas any\b|<any>)/.test(l)) {
    const near = `${l}\n${src.get(f)[n - 2] ?? ""}`;
    if (!near.includes("accept-allow: S-07")) anyCount.set(f, (anyCount.get(f) ?? 0) + 1);
  }
});
for (const [f, c] of [...anyCount].sort((a, b) => b[1] - a[1]).slice(0, 15)) add("S-07", "FAIL", f, 0, `${c} use(s) of \`any\` (AGENTS.md: zero)`);

// S-08 SQLite-only dialect outside db layer
eachLine((f) => inServer(f) && !isTest(f) && !/(\/db\.ts|\/migrations\.ts|schema\.sql)$/.test(f), (f, l, n) => {
  const m = l.match(/datetime\(|strftime\(|INSERT\s+OR\s+(REPLACE|IGNORE)|\bIFNULL\(|\bPRAGMA\b|AUTOINCREMENT|\bGLOB\b|\browid\b/i);
  if (m) add("S-08", "FLAG", f, n, `SQLite-only syntax: ${m[0]}`);
});

// S-09 multer without cleanup
for (const [f, lines] of src) {
  if (!inServer(f)) continue;
  const text = lines.join("\n");
  if (/multer\s*\(/.test(text) && !/unlink(Sync)?\s*\(|fs\.rm(Sync)?\s*\(/.test(text)) {
    const n = lines.findIndex((l) => /multer\s*\(/.test(l)) + 1;
    add("S-09", "FLAG", f, n, "upload handler never deletes files (orphans on failure)");
  }
}

// S-10 file size limits (AGENTS.md)
for (const [f, lines] of src) {
  if (isTest(f)) continue;
  const n = lines.length;
  if (/^client\/src\/pages\/.*\.tsx$/.test(f)) { if (n > 800) add("S-10", "FAIL", f, 0, `${n} lines (> 800: must split)`); else if (n > 500) add("S-10", "FLAG", f, 0, `${n} lines (> 500: review)`); }
  else if (/^client\/src\/components\/.*\.tsx$/.test(f) && n > 400) add("S-10", "FLAG", f, 0, `${n} lines (> 400)`);
  else if (/^server\/src\/services\/.*\.ts$/.test(f) && n > 700) add("S-10", "FLAG", f, 0, `${n} lines (> 700)`);
  else if (/^server\/src\/routes\/.*\.ts$/.test(f) && n > 400) add("S-10", "FLAG", f, 0, `${n} lines (> 400: move logic to services)`);
}

// S-11 status update without status precondition
for (const [f, lines] of src) {
  if (!inServer(f) || isTest(f)) continue;
  const text = lines.join("\n");
  const re = /UPDATE\s+cases\s+SET[^;`]*?\bstatus\b[^;`]*?WHERE\s+id\s*=\s*\?(?![^;`]*\bstatus\s*=)/gi;
  let m;
  while ((m = re.exec(text))) add("S-11", "FLAG", f, text.slice(0, m.index).split("\n").length, "status UPDATE has no `AND status = ?` precondition (R-02)");
}

// S-12 client routes with no inbound reference
const appFile = [...src.keys()].find((f) => /client\/src\/App\.tsx$/.test(f));
if (appFile) {
  const lines = src.get(appFile);
  lines.forEach((l, i) => {
    const m = l.match(/<Route[^>]*\bpath=["']([^"'*]+)["']/);
    if (!m || m[1] === "/") return;
    const prefix = m[1].split("/:")[0];
    const refd = [...src].some(([f, ls]) => inClient(f) && f !== appFile && ls.some((x) => x.includes(`"${prefix}`) || x.includes(`'${prefix}`) || x.includes(`\`${prefix}`)));
    if (!refd) add("S-12", "FLAG", appFile, i + 1, `route ${m[1]}: no navigation or link found (orphan?)`);
  });
}

// S-THEME avoid hardcoded light surfaces/hexes in client UI components
const THEME_SKIP = new Set([
  "client/src/components/PhotoAnnotator.tsx",
  "client/src/components/PhotoAnnotatorToolbar.tsx",
  "client/src/components/CaseLightboxModal.tsx",
]);
eachLine(
  (f) => inClient(f) && f.endsWith(".tsx") && !THEME_SKIP.has(f),
  (f, l, n) => {
    if (f === "client/src/pages/Login.tsx" && l.includes("bg-white/10")) return;
    if (/\bbg-white\b|#(121C2A|424750|C3C6D1)\b/i.test(l)) {
      add("S-THEME", "FLAG", f, n, "use semantic theme tokens (bg-surface, text-ink, text-ink-muted, border-border) instead of hardcoded light classes/hexes");
    }
  },
);

// report
const order = { FAIL: 0, FLAG: 1, INFO: 2 };
out.sort((a, b) => order[a.sev] - order[b.sev] || a.id.localeCompare(b.id));
console.log(`## accept-static  root=${root}  files=${files.length}  date=${new Date().toISOString().slice(0, 10)}\n`);
if (argv.includes("--routes")) {
  console.log("| Method | Path | Guard | Where |\n|---|---|---|---|");
  for (const r of routes) console.log(`| ${r.method} | ${r.p} | ${r.how} | ${r.f}:${r.line} |`);
  console.log("");
}
console.log("| ID | Sev | Where | Message |\n|---|---|---|---|");
for (const o of out) console.log(`| ${o.id} | ${o.sev} | ${o.where} | ${o.msg} |`);
const c = (s) => out.filter((o) => o.sev === s).length;
console.log(`\nFAIL=${c("FAIL")} FLAG=${c("FLAG")} INFO=${c("INFO")}  (heuristic scan; explain every FLAG in the report)`);
process.exit(c("FAIL") > 0 ? 1 : 0);
