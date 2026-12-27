import { Router } from "express";
import { requireActor, requireRoles } from "../auth.js";
import { AppError } from "../lib/appError.js";
import { checkMcpTokenRateLimit, getClientIp, isIpAuthBlocked, recordIpAuthFailure } from "../lib/mcpRateLimit.js";
import { isRoleAllowedMcp } from "../services/digestSchedulerService.js";
import {
  approveMcpProposal,
  getMcpProposalDetail,
  listMcpProposals,
  rejectMcpProposal,
} from "../services/mcpProposalService.js";
import {
  authenticateMcpBearer,
  createMcpToken,
  getAiCallLogSummary,
  getMcpCatalog,
  handleStatelessMcpRequest,
  isHostOriginAllowed,
  listAiCallLogs,
  listMcpTokens,
  revokeMcpToken,
  runMcpToolPreview,
} from "../services/mcpServerService.js";

export const router = Router();

router.post("/", async (req, res, next) => {
  const clientIp = getClientIp(req);
  try {
    if (req.query.token || req.query.api_key || req.query.access_token) {
      throw new AppError(401, "query_token_forbidden", "禁止透過 URL query string 傳遞 Token，請改用 Authorization: Bearer");
    }
    if (!isHostOriginAllowed(req)) {
      throw new AppError(403, "invalid_host_origin", "不允許的 Host 或 Origin");
    }
    const authBlock = isIpAuthBlocked(clientIp);
    if (authBlock.blocked) {
      res.setHeader("Retry-After", String(authBlock.retryAfterSec));
      res.status(429).json({ error: "too_many_auth_failures", message: "驗證失敗次數過多，請稍後再試" });
      return;
    }
    let authCtx;
    try {
      authCtx = authenticateMcpBearer(req);
    } catch (authErr) {
      if (authErr instanceof AppError && authErr.status === 401) {
        recordIpAuthFailure(clientIp);
      }
      throw authErr;
    }
    const rate = checkMcpTokenRateLimit(authCtx.tokenId);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSec));
      res.status(429).json({ error: "rate_limit_exceeded", message: "請求過於頻繁，請稍後再試" });
      return;
    }
    await handleStatelessMcpRequest(req, res, authCtx);
  } catch (err) {
    next(err);
  }
});

router.get("/", (_req, res) => {
  res.setHeader("Allow", "POST");
  res.status(405).json({ error: "method_not_allowed", message: "Stateless MCP endpoint accepts POST only" });
});

router.delete("/", (_req, res) => {
  res.setHeader("Allow", "POST");
  res.status(405).json({ error: "method_not_allowed", message: "Stateless MCP endpoint accepts POST only" });
});

router.get("/access", requireActor, (req, res) => {
  res.json({
    data: {
      allowed: isRoleAllowedMcp(req.actorInfo!),
      role: req.actorInfo!.role,
    },
  });
});

router.get("/tokens", requireActor, (req, res, next) => {
  try {
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : undefined;
    const includeRevoked = req.query.include_revoked === "1" || req.query.include_revoked === "true";
    res.json(listMcpTokens(req.actorInfo!, { limit, offset, includeRevoked }));
  } catch (err) {
    next(err);
  }
});

router.post("/tokens", requireActor, (req, res, next) => {
  try {
    const data = createMcpToken(
      req.actorInfo!,
      (req.body ?? {}) as { name?: string; expires_in_days?: number | null; scopes?: string[] },
    );
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

router.delete("/tokens/:id", requireActor, (req, res, next) => {
  try {
    res.json({ data: revokeMcpToken(req.actorInfo!, String(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

router.get("/tools", requireActor, (req, res, next) => {
  try {
    if (!isRoleAllowedMcp(req.actorInfo!)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
    }
    res.json({ data: getMcpCatalog(req.actorInfo!) });
  } catch (err) {
    next(err);
  }
});

router.post("/tools/:name/test", requireActor, (req, res, next) => {
  try {
    if (!isRoleAllowedMcp(req.actorInfo!)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 連線");
    }
    const args = (req.body?.arguments ?? {}) as Record<string, unknown>;
    const result = runMcpToolPreview(req.actorInfo!, String(req.params.name), args);
    res.json({
      data: result.payload,
      meta: {
        result_bytes: result.resultBytes,
        truncated: result.truncated,
        latency_ms: result.latencyMs,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/audit-logs/summary", requireActor, requireRoles("admin"), (req, res) => {
  const days = req.query.days ? Number(req.query.days) : 7;
  res.json({ data: getAiCallLogSummary(days) });
});

router.get("/audit-logs", requireActor, requireRoles("admin"), (req, res) => {
  const result = listAiCallLogs({
    feature: typeof req.query.feature === "string" ? req.query.feature : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    provider: typeof req.query.provider === "string" ? req.query.provider : undefined,
    limit: req.query.limit ? Number(req.query.limit) : 25,
    offset: req.query.offset ? Number(req.query.offset) : 0,
  });
  res.json(result);
});

router.get("/proposals", requireActor, (req, res, next) => {
  try {
    if (!isRoleAllowedMcp(req.actorInfo!)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
    }
    const result = listMcpProposals(req.actorInfo!, {
      status: typeof req.query.status === "string" ? req.query.status : undefined,
      proposal_type: typeof req.query.proposal_type === "string" ? req.query.proposal_type : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 25,
      offset: req.query.offset ? Number(req.query.offset) : 0,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get("/proposals/:id", requireActor, (req, res, next) => {
  try {
    if (!isRoleAllowedMcp(req.actorInfo!)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
    }
    res.json({ data: getMcpProposalDetail(req.actorInfo!, String(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

router.post("/proposals/:id/approve", requireActor, (req, res, next) => {
  try {
    if (!isRoleAllowedMcp(req.actorInfo!)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
    }
    const overrides = (req.body ?? {}) as Record<string, unknown>;
    res.json({ data: approveMcpProposal(req.actorInfo!, String(req.params.id), overrides) });
  } catch (err) {
    next(err);
  }
});

router.post("/proposals/:id/reject", requireActor, (req, res, next) => {
  try {
    if (!isRoleAllowedMcp(req.actorInfo!)) {
      throw new AppError(403, "mcp_role_disabled", "目前角色未開放使用 MCP 提案");
    }
    const reviewNote = typeof req.body?.review_note === "string" ? req.body.review_note : undefined;
    res.json({ data: rejectMcpProposal(req.actorInfo!, String(req.params.id), reviewNote) });
  } catch (err) {
    next(err);
  }
});
