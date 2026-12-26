#!/usr/bin/env python3
"""Validate, summarize, and diff backend-audit.json files."""
import json
import pathlib
import re
import sys
from collections import Counter

REQUIRED_KEYS = {
    "id", "category", "severity", "impact", "likelihood",
    "effort", "confidence", "location", "evidence",
    "description", "fix", "verification", "passes",
}
SEVERITIES = {"Blocker", "High", "Medium", "Low"}
EFFORTS = {"S", "M", "L"}
CONFIDENCES = {"confirmed", "needs_validation", "suspected"}


def load_items(path: str):
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list):
        raise ValueError("Root must be a JSON array")
    return data


def load_defined_rules(rules_dir: str) -> set[str]:
    defined = set()
    for p in pathlib.Path(rules_dir).rglob("*.md"):
        text = p.read_text(encoding="utf-8")
        for m in re.finditer(r"^\|\s*`([A-Z]{2,5}-\d{3})`\s*\|", text, re.MULTILINE):
            defined.add(m.group(1))
    return defined


def cmd_validate(path: str, rules_dir: str | None = None) -> int:
    items = load_items(path)
    defined_rules = load_defined_rules(rules_dir) if rules_dir else None
    errors = []
    seen_ids = set()
    for idx, item in enumerate(items):
        missing = REQUIRED_KEYS - set(item.keys())
        if missing:
            errors.append(f"Item {idx}: missing keys {sorted(missing)}")
        if item.get("id") in seen_ids:
            errors.append(f"Item {idx}: duplicate id {item.get('id')}")
        seen_ids.add(item.get("id"))
        if item.get("severity") not in SEVERITIES:
            errors.append(f"Item {idx}: invalid severity {item.get('severity')}")
        if item.get("effort") not in EFFORTS:
            errors.append(f"Item {idx}: invalid effort {item.get('effort')}")
        if item.get("confidence") not in CONFIDENCES:
            errors.append(f"Item {idx}: invalid confidence {item.get('confidence')}")
        if item.get("confidence") in {"suspected", "needs_validation"} and item.get("severity") == "Blocker":
            errors.append(f"Item {idx}: {item.get('confidence')} finding cannot be Blocker")
        if item.get("confidence") == "needs_validation":
            holds_if = item.get("holds_if")
            if not isinstance(holds_if, str) or not holds_if.strip():
                errors.append(f"Item {idx}: needs_validation finding requires non-empty string 'holds_if'")
            vq = item.get("validation_questions")
            if not isinstance(vq, list) or not vq or not all(isinstance(q, str) and q.strip() for q in vq):
                errors.append(f"Item {idx}: needs_validation finding requires non-empty list of strings 'validation_questions'")
        if not isinstance(item.get("passes"), bool):
            errors.append(f"Item {idx}: passes must be boolean")
        if defined_rules is not None:
            rid = item.get("rule_id")
            if rid and rid not in defined_rules:
                errors.append(f"Item {idx}: undefined rule_id {rid}")
    if errors:
        for e in errors:
            print("ERROR:", e)
        return 1
    print(f"OK: {len(items)} items valid")
    return 0


def cmd_summary(path: str) -> int:
    items = load_items(path)
    sev = Counter(i.get("severity") for i in items)
    conf = Counter(i.get("confidence") for i in items)
    passed = sum(1 for i in items if i.get("passes") is True)
    print(f"total={len(items)} passed={passed} open={len(items) - passed}")
    for s in ("Blocker", "High", "Medium", "Low"):
        print(f"  {s}: {sev.get(s, 0)}")
    print(
        f"  confidence: confirmed={conf.get('confirmed', 0)} "
        f"needs_validation={conf.get('needs_validation', 0)} "
        f"suspected={conf.get('suspected', 0)}"
    )
    return 0


def cmd_diff(old_path: str, new_path: str) -> int:
    old_map = {i["id"]: i for i in load_items(old_path)}
    new_map = {i["id"]: i for i in load_items(new_path)}
    regressions, newly_passed, added, desc_changed = [], [], [], []
    for k, new_i in new_map.items():
        if k not in old_map:
            added.append(k)
            continue
        old_i = old_map[k]
        if old_i.get("description") != new_i.get("description"):
            desc_changed.append(k)
        if old_i.get("passes") is False and new_i.get("passes") is True:
            newly_passed.append(k)
        if old_i.get("passes") is True and new_i.get("passes") is False:
            regressions.append(k)
    print(f"newly_passed={newly_passed}")
    print(f"regressions={regressions}")
    print(f"added={added}")
    if desc_changed:
        print(f"VIOLATION description_changed={desc_changed}")
    return 1 if (regressions or desc_changed) else 0


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: audit_json.py <validate|summary|diff> <file> [new_file]", file=sys.stderr)
        sys.exit(2)
    cmd = sys.argv[1]
    if cmd == "validate":
        rules_dir = None
        if "--rules" in sys.argv:
            r_idx = sys.argv.index("--rules")
            if r_idx + 1 >= len(sys.argv):
                print("Missing path after --rules", file=sys.stderr)
                sys.exit(2)
            rules_dir = sys.argv[r_idx + 1]
        sys.exit(cmd_validate(sys.argv[2], rules_dir))
    if cmd == "summary":
        sys.exit(cmd_summary(sys.argv[2]))
    if cmd == "diff" and len(sys.argv) >= 4:
        sys.exit(cmd_diff(sys.argv[2], sys.argv[3]))
    print("Invalid command or arguments", file=sys.stderr)
    sys.exit(2)
