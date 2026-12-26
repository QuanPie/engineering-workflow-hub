# AI & LLM Integration

Treat LLM inputs, outputs, and tool calls as untrusted and expensive.

## Rule IDs & Impact Levels

| Rule ID | Impact | Requirement |
| :--- | :--- | :--- |
| `AI-001` | CRITICAL | Defend against prompt injection: separate system prompts from untrusted text, allowlist tools, and validate all structured outputs with schemas. |
| `AI-002` | CRITICAL | Never put secrets in prompts and redact sensitive PII before calling external model APIs. |
| `AI-003` | HIGH | Enforce per-user/tenant token & cost budgets, explicit timeouts/streaming, and fallback models. |

## Checklist
- **Prompt injection defense**: separate system instructions from untrusted user/retrieved text; never let model output execute arbitrary SQL, shell commands, or unvalidated URLs.
- **Tool allowlists**: expose only minimal, schema-validated tools with server-side authZ checks on every tool call.
- **Secrets & PII**: never put API keys or raw sensitive PII into prompts; redact PII before sending to external model APIs.
- **Timeouts, streaming & fallbacks**: set explicit timeouts, stream long responses (SSE) to avoid gateway timeouts, and configure fallback models or graceful degradation.
- **Token & cost budgets**: enforce per-user/tenant rate limits and `max_tokens` caps.
- **Output validation**: parse structured outputs against a strict schema (e.g., Zod/Pydantic) with safe retry/fallback on parse failure.
- **Prompt evals**: version prompts and run regression evals before changing models or system prompts.

## Bad vs Good
```ts
// Bad: trusts model output directly as SQL
const sql = await llm.generate(`Write SQL for: ${req.body.question}`);
return db.query(sql);

// Good: model outputs structured intent, validated by schema, mapped to parameterized query
const intent = IntentSchema.parse(await llm.generateJson(prompt, { maxTokens: 300 }));
return db.query('SELECT id, name FROM items WHERE category = $1 LIMIT 50', [intent.category]);
```

## Audit Hints
- Grep for LLM SDK calls missing `timeout`, `max_tokens`, rate limits, or schema validation.
- Check if user input is concatenated into system prompts without delimiters or output validation.
