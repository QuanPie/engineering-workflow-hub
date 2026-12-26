import { Router } from "express";
import { requireActor, requireRoles } from "../auth.js";
import { AppError } from "../lib/appError.js";
import { isRoleAllowedMcp } from "../services/digestSchedulerService.js";
import {
  authenticateMcpBearer,
  createMcpToken,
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
  try {
    if (req.query.token || req.query.api_key || req.query.access_token) {
      throw new AppError(401, "query_token_forbidden", "禁止透過 URL query string 傳遞 Token，請改用 Authorization: Bearer");
    }
    if (!isHostOriginAllowed(req)) {
      throw new AppError(403, "invalid_host_origin", "不允許的 Host 或 Origin");
    }
    const actorInfo = authenticateMcpBearer(req);
    await handleStatelessMcpRequest(req, res, actorInfo);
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
      allowed: isRoleAllowedMcp(req.actorInfo!.role),
      role: req.actorInfo!.role,
    },
  });
});

router.get("/tokens", requireActor, (req, res, next) => {
  try {
    res.json({ data: listMcpTokens(req.actorInfo!) });
  } catch (err) {
    next(err);
  }
});

router.post("/tokens", requireActor, (req, res, next) => {
  try {
    const data = createMcpToken(req.actorInfo!, (req.body ?? {}) as { name?: string; expires_in_days?: number });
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

router.get("/tools", requireActor, (_req, res) => {
  res.json({ data: getMcpCatalog() });
});

router.post("/tools/:name/test", requireActor, (req, res, next) => {
  try {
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
