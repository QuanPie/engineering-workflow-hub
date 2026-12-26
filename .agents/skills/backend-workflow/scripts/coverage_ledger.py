#!/usr/bin/env python3
"""Lightweight SHA-256 content-hash coverage ledger for incremental (--stale-only) re-audits."""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import re
import sys

IGNORED_DIRS = {
    ".git", "node_modules", "venv", ".venv", "__pycache__",
    "dist", "build", ".next", ".turbo", "coverage",
}
HEX64_RE = re.compile(r"^[0-9a-f]{64}$")


def utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def walk_project_files(root: pathlib.Path) -> list[pathlib.Path]:
    files: list[pathlib.Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in IGNORED_DIRS)
        for fn in sorted(filenames):
            fp = pathlib.Path(dirpath) / fn
            if fp.is_file():
                files.append(fp)
    return files


def cmd_record(args: argparse.Namespace) -> int:
    root = pathlib.Path(args.project_root).resolve()
    ledger_path = pathlib.Path(args.ledger)
    if not ledger_path.is_absolute():
        ledger_path = (root / ledger_path).resolve()

    domains = sorted({d.strip() for d in args.domains.split(",") if d.strip()})
    if not domains:
        print("ERROR: --domains must contain at least one domain", file=sys.stderr)
        return 2

    if ledger_path.exists():
        data = json.loads(ledger_path.read_text(encoding="utf-8"))
    else:
        data = {"version": 1, "updated_at": utc_now(), "files": {}}

    files_map: dict = data.setdefault("files", {})
    targets: list[pathlib.Path] = []
    if args.all:
        targets = walk_project_files(root)
    else:
        for p_str in args.paths:
            p = pathlib.Path(p_str)
            if not p.is_absolute():
                p = root / p
            p = p.resolve()
            if p.is_dir():
                targets.extend(walk_project_files(p))
            elif p.is_file():
                targets.append(p)
            else:
                print(f"WARN: skipping missing path {p_str}", file=sys.stderr)

    now = utc_now()
    recorded = 0
    for fp in targets:
        try:
            rel = fp.relative_to(root).as_posix()
        except ValueError:
            print(f"WARN: skipping path outside project_root: {fp}", file=sys.stderr)
            continue
        digest = sha256_file(fp)
        existing = files_map.get(rel)
        if existing and existing.get("sha256") == digest and not args.replace_domains:
            merged_domains = sorted(set(existing.get("domains", [])) | set(domains))
        else:
            merged_domains = domains
        files_map[rel] = {
            "sha256": digest,
            "domains": merged_domains,
            "audited_at": now,
        }
        recorded += 1

    data["version"] = 1
    data["updated_at"] = now
    ledger_path.parent.mkdir(parents=True, exist_ok=True)
    ledger_path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"OK: recorded {recorded} file(s) into {ledger_path}")
    return 0


def cmd_stale(args: argparse.Namespace) -> int:
    root = pathlib.Path(args.project_root).resolve()
    ledger_path = pathlib.Path(args.ledger)
    if not ledger_path.is_absolute():
        ledger_path = (root / ledger_path).resolve()

    if not ledger_path.exists():
        print(f"ERROR: ledger not found: {ledger_path}", file=sys.stderr)
        return 1

    data = json.loads(ledger_path.read_text(encoding="utf-8"))
    tracked: dict = data.get("files", {})
    disk_files = {fp.relative_to(root).as_posix(): fp for fp in walk_project_files(root)}

    new_files, modified, unchanged, deleted = [], [], [], []
    for rel, fp in sorted(disk_files.items()):
        if rel not in tracked:
            new_files.append(rel)
        elif tracked[rel].get("sha256") != sha256_file(fp):
            modified.append(rel)
        else:
            unchanged.append(rel)

    for rel in sorted(tracked.keys()):
        if rel not in disk_files:
            deleted.append(rel)

    if args.json:
        print(json.dumps({
            "new": new_files,
            "modified": modified,
            "unchanged_count": len(unchanged),
            "deleted": deleted,
        }, indent=2))
        return 0

    stale_count = len(new_files) + len(modified)
    print(f"stale={stale_count} unchanged={len(unchanged)} deleted={len(deleted)}")
    for rel in new_files:
        print(f"NEW {rel}")
    for rel in modified:
        print(f"MODIFIED {rel}")
    for rel in deleted:
        print(f"DELETED {rel}")
    return 0


def cmd_validate(args: argparse.Namespace) -> int:
    ledger_path = pathlib.Path(args.ledger)
    try:
        data = json.loads(ledger_path.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"ERROR: failed to read ledger: {e}", file=sys.stderr)
        return 1

    errors: list[str] = []
    if data.get("version") != 1:
        errors.append("version must be 1")
    files = data.get("files")
    if not isinstance(files, dict):
        errors.append("files must be an object")
    else:
        for rel, entry in files.items():
            if not isinstance(entry, dict):
                errors.append(f"{rel}: entry must be an object")
                continue
            if not isinstance(entry.get("sha256"), str) or not HEX64_RE.match(entry["sha256"]):
                errors.append(f"{rel}: sha256 must be 64-char lowercase hex")
            domains = entry.get("domains")
            if not isinstance(domains, list) or not domains or not all(isinstance(d, str) and d.strip() for d in domains):
                errors.append(f"{rel}: domains must be a non-empty list of strings")
            if not isinstance(entry.get("audited_at"), str) or not entry["audited_at"].strip():
                errors.append(f"{rel}: audited_at must be a non-empty string")

    if errors:
        for e in errors:
            print("ERROR:", e)
        return 1
    print(f"OK: {len(files)} tracked files valid")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Content-hash coverage ledger for backend-workflow")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_rec = sub.add_parser("record", help="Record audited file hashes and domains")
    p_rec.add_argument("project_root")
    p_rec.add_argument("--ledger", required=True)
    p_rec.add_argument("--domains", required=True, help="Comma-separated domains")
    p_rec.add_argument("--all", action="store_true", help="Record all non-ignored files")
    p_rec.add_argument("--replace-domains", action="store_true")
    p_rec.add_argument("paths", nargs="*")

    p_stale = sub.add_parser("stale", help="List new, modified, and deleted files since last audit")
    p_stale.add_argument("project_root")
    p_stale.add_argument("--ledger", required=True)
    p_stale.add_argument("--json", action="store_true")

    p_val = sub.add_parser("validate", help="Validate ledger JSON schema")
    p_val.add_argument("ledger")

    args = parser.parse_args()
    if args.cmd == "record":
        return cmd_record(args)
    if args.cmd == "stale":
        return cmd_stale(args)
    if args.cmd == "validate":
        return cmd_validate(args)
    return 2


if __name__ == "__main__":
    sys.exit(main())
