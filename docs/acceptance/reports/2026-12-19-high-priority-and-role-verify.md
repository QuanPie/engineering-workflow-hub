# Acceptance Report: High-Priority Remediation & Role-Based Verification (2026-12-19)

- Level: **FULL** (touches auth/upload/backup/handover audit)
- Base Commit: `ceb8756` (main)
- Scope: `F-02`, `F-03`, `F-05`, `F-06`, `F-07`, `F-24`, `F-29` (sync), plus verification notes for `F-18`, `F-21`, `F-28`, `F-30`.

## 1. Role-Based Verification Matrix

| Role | Findings | Verified Behaviour | Result |
|---|---|---|---|
| `anonymous` | `F-05`, `F-06` | `GET /api/cases`, `POST /api/cases`, `POST /api/cases/:id/locations`, `POST /api/evidence/upload` all return `401`. Frontend `/portal`, `/third-party`, `/report` redirect unauthenticated users to `/login`. | PASS |
| `third_party` | `F-07` | Creating a case defaults `visibility` to `shared` and records real actor ID (`u_tp_verify`). Reporter sees own case in `GET /api/cases`; internal-only cases stay hidden. | PASS |
| `engineer` | `F-03` | Spoofed `.jpg` (HTML bytes) rejected with `415` and deleted from disk. Nonexistent case upload rejected with `404` and deleted. 20 valid PNGs succeed (`201`); 21st rejected with `422` and deleted (exact 20 files remain). | PASS |
| `pm` | `F-24` | `DELETE /api/handovers/:id` marks batch `cancelled`, soft-removes `handover_cases` (`in_scope = 0`, `removed_at` populated), and emits both `cancel_handover` (batch) and `handover_cancelled` (per-case) audit rows. | PASS |
| `admin` | `F-02` | `VACUUM INTO` online backup + temp restore drill pass `PRAGMA integrity_check = ok` with matching counts across all 5 core tables (`cases=293`, `handovers=4`, `evidences=373`, `audit_logs=230`, `users=16`). | PASS |

## 2. Gates
- `npm run typecheck`: exit `0` (`F-29` synced to `DONE`)
- `npm run build:server`: exit `0`
- `npm run build:client`: exit `0`
- `npm test`: `17/17` pass (`0` fail)
- `npm run db:backup:verify`: exit `0`, `restore_integrity=ok`, zero table count mismatches
- `npm run accept:static`: `FAIL=1 FLAG=48 INFO=3` (down from `FLAG=50`; `S-01` guest-path flags and `S-09` `evidence.ts` orphan flag resolved; remaining `S-04` is the known guarded literal in `userService.ts:33`)

## 3. Remaining Open / Unverified Notes
- `F-30` (`UNVERIFIED`): No Dockerfile / compose / `.env` / systemd file exists in the repo; confirm `NODE_ENV=production` and `SEED_PASSWORD` on the target host before production release.
- `F-28` (`PARTIAL`): `/admin/locations` is linked in `AppSidebar.tsx:104` (not an orphan). `/feedback` standalone route remains without a sidebar link because UI opens `FeedbackModal`.
- `F-18` (`PARTIAL`): Dead `entered_by = 'third_party'` filter removed under `F-07`; legacy redirects `/handovers` and `/cases/:id/pm` remain pending confirmation.
- `F-21` (`UNVERIFIED`): `docs/01-reference/*.bak` files remain pending user decision.
