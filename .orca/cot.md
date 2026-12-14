# Chain-of-Thought Execution Protocol

Execute strictly in 5 steps. Ban verbose self-talk, filler, and narrative prose.

1. **Input Contract**: Parse objective, I/O schema, constraints, and done criteria. Reject ambiguous or low-ROI scope before acting.
2. **Impact Scope**: Locate exact files, callers, types, and interfaces via targeted reads/searches. Enumerate affected paths only.
3. **Isolation Check**: Verify isolated worktree (non-`main` branch / Orca child worktree) or `backup/*` tag before editing tracked files. Abort if neither exists.
4. **Atomic Change**: Implement minimal diff obeying `AGENTS.md` and `.orca/skill.md` tiered limits (routes `<=400`, services `<=700`, pages `500/800`, components `<=400`, logic fn `<=40`, depth `<=3`, args `<=3`).
5. **Edge-Case Verification**: Run `npm run build:server`, `npm run typecheck`, `npm test`, `npm run build:client`, and `client` `tsc --noEmit`; check null, empty, boundary, and error paths; inspect `git diff --stat`.

## Output Format
- Emit compact key-value deltas, file:line citations, and pass/fail signals only.
- Never restate unchanged code or narrate tool calls.
