import { createHash } from "node:crypto";

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src).sort()) {
    const v = src[key];
    if (v !== undefined) out[key] = canonicalize(v);
  }
  return out;
}

export function hashArgs(args: unknown): string {
  const serialized = JSON.stringify(canonicalize(args ?? {}));
  return createHash("sha256").update(serialized).digest("hex");
}

export function sanitizeErrorMessage(err: unknown, maxLen = 300): string {
  const raw = err instanceof Error ? err.message : String(err ?? "unknown error");
  const redacted = raw
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_\-]{8,}\b/g, "sk-[REDACTED]")
    .replace(/\bAIza[A-Za-z0-9_\-]{8,}\b/g, "AIza[REDACTED]")
    .replace(/\bmcp_pat_[A-Za-z0-9_\-]{8,}\b/g, "mcp_pat_[REDACTED]")
    .replace(/([?&](?:key|api_key|token|access_token)=)[^&\s]+/gi, "$1[REDACTED]");
  return redacted.length > maxLen ? `${redacted.slice(0, maxLen)}…` : redacted;
}

export function sanitizeUntrustedText(text: string, maxLen = 4000): string {
  const cleaned = text
    // Strip ASCII control chars (keep \t, \n, \r) and invisible Unicode directional/zero-width marks
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

export function wrapUntrustedData(label: string, text: string, maxLen = 4000): string {
  const safeLabel = label.replace(/[^A-Za-z0-9_\-]/g, "_");
  const safeText = sanitizeUntrustedText(text, maxLen).replace(/<\/?untrusted_field_data[^>]*>/gi, "");
  return `<untrusted_field_data name="${safeLabel}">\n${safeText}\n</untrusted_field_data>`;
}

export function wrapSiteRules(rulesText: string, maxChars = 3000): string {
  const safeText = sanitizeUntrustedText(rulesText, maxChars).replace(/<\/?site_rules>/gi, "");
  if (!safeText) return "";
  return `<site_rules>\n${safeText}\n</site_rules>`;
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);

export function isRetryableUpstreamStatus(status: number): boolean {
  return RETRYABLE_HTTP_STATUSES.has(status);
}
