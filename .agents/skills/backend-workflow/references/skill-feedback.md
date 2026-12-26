# Skill Feedback & Maintenance

When a user reports that `backend-workflow` gave outdated, incorrect, overly strict, or missing guidance:

1. **Identify the exact source**: note which file (`SKILL.md`, `references/*.md`, `references/stacks/*.md`, or `scripts/*`) caused the issue.
2. **Verify against primary sources**: check the project's installed versions and official docs before changing a rule.
3. **Update conservatively**:
   - Fix the inaccurate rule or add the missing anti-pattern/edge case.
   - Do not bloat `SKILL.md`; place domain details in the relevant reference file.
   - Keep examples minimal and stack-accurate.
4. **Update `CHANGELOG.md`** with the date, version bump, and a one-line summary.
5. **Re-run structural checks** (script smoke checks, link check, `audit_json.py validate`) after editing.
