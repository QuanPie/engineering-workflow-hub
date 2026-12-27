import type { Request } from "express";

interface TokenBucketState {
  tokens: number;
  lastRefillMs: number;
}

interface FailWindowState {
  count: number;
  resetAt: number;
}

const tokenBuckets = new Map<string, TokenBucketState>();
const ipAuthFailures = new Map<string, FailWindowState>();

const AUTH_FAIL_WINDOW_MS = 15 * 60_000;

function getTokenRatePerMin(): number {
  const n = Number(process.env.MCP_TOKEN_RATE_LIMIT ?? 60);
  return Number.isFinite(n) && n > 0 ? n : 60;
}

function getTokenBurst(): number {
  const n = Number(process.env.MCP_TOKEN_BURST ?? 15);
  return Number.isFinite(n) && n > 0 ? n : 15;
}

function getAuthFailLimit(): number {
  const n = Number(process.env.MCP_AUTH_FAIL_LIMIT ?? 30);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

export function getClientIp(req: Request): string {
  if (process.env.TRUST_CF_HEADER === "true") {
    const cfIp = req.headers["cf-connecting-ip"];
    if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

export function checkMcpTokenRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const ratePerMin = getTokenRatePerMin();
  const burst = Math.max(getTokenBurst(), 1);
  const refillPerMs = ratePerMin / 60_000;

  let state = tokenBuckets.get(key);
  if (!state) {
    state = { tokens: burst, lastRefillMs: now };
  } else {
    const elapsed = Math.max(0, now - state.lastRefillMs);
    state.tokens = Math.min(burst, state.tokens + elapsed * refillPerMs);
    state.lastRefillMs = now;
  }

  if (state.tokens < 1) {
    tokenBuckets.set(key, state);
    const waitMs = (1 - state.tokens) / refillPerMs;
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)) };
  }

  state.tokens -= 1;
  tokenBuckets.set(key, state);

  if (tokenBuckets.size > 10_000) {
    for (const [k, v] of tokenBuckets) {
      if (now - v.lastRefillMs > 10 * 60_000) tokenBuckets.delete(k);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function isIpAuthBlocked(ip: string): { blocked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const state = ipAuthFailures.get(ip);
  if (!state) return { blocked: false, retryAfterSec: 0 };
  if (state.resetAt <= now) {
    ipAuthFailures.delete(ip);
    return { blocked: false, retryAfterSec: 0 };
  }
  if (state.count >= getAuthFailLimit()) {
    return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((state.resetAt - now) / 1000)) };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordIpAuthFailure(ip: string): void {
  const now = Date.now();
  let state = ipAuthFailures.get(ip);
  if (!state || state.resetAt <= now) {
    state = { count: 0, resetAt: now + AUTH_FAIL_WINDOW_MS };
  }
  state.count += 1;
  ipAuthFailures.set(ip, state);

  if (ipAuthFailures.size > 10_000) {
    for (const [k, v] of ipAuthFailures) {
      if (v.resetAt <= now) ipAuthFailures.delete(k);
    }
  }
}

export function resetMcpRateLimitState(): void {
  tokenBuckets.clear();
  ipAuthFailures.clear();
}
