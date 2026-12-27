import express from "express";
import type { Express } from "express";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { db } from "./db.js";
import { UPLOAD_DIR } from "./config.js";
import { corsOrigin, rateLimit, securityHeaders } from "./security.js";
import { router as casesRouter } from "./routes/cases.js";
import { router as dashboardRouter } from "./routes/dashboard.js";
import { router as evidenceRouter } from "./routes/evidence.js";
import { router as notificationsRouter } from "./routes/notifications.js";
import { router as locationsRouter } from "./routes/locations.js";
import { router as authRouter } from "./routes/auth.js";
import { router as handoversRouter } from "./routes/handovers.js";
import { router as contractorsRouter } from "./routes/contractors.js";
import { router as usersRouter } from "./routes/users.js";
import { router as feedbacksRouter } from "./routes/feedbacks.js";
import { router as reportsRouter } from "./routes/reports.js";
import { router as adminAutomationRouter } from "./routes/adminAutomation.js";
import { adminAiRouter, router as adminAiSkillsRouter } from "./routes/adminAiSkills.js";
import { router as mcpRouter } from "./routes/mcp.js";
import { router as aiRouter } from "./routes/ai.js";
import { ensureSeedUsers } from "./services/userService.js";
import { startDigestScheduler, stopDigestScheduler } from "./services/digestSchedulerService.js";
import { idempotencyGuard } from "./lib/idempotency.js";
import { AppError } from "./lib/appError.js";
import { registerChannelAdapter } from "./services/channelAdapter.js";
import { createTelegramAdapter, startTelegramPolling, stopTelegramPolling } from "./services/telegramAdapter.js";
import { createLineAdapter } from "./services/lineAdapter.js";
import { processIncomingBotEvents } from "./services/botCommandService.js";
import { refreshBotProfilesIfMissing, syncBotEnvFromDb } from "./services/botSettingsService.js";

const telegramAdapter = createTelegramAdapter();
const lineAdapter = createLineAdapter();
registerChannelAdapter(telegramAdapter);
registerChannelAdapter(lineAdapter);

export function createApp(): Express {
  syncBotEnvFromDb();
  const app = express();
  app.disable("x-powered-by");
  const rawTrustProxy = process.env.TRUST_PROXY;
  if (rawTrustProxy === undefined || rawTrustProxy === "") app.set("trust proxy", 1);
  else if (rawTrustProxy === "true") app.set("trust proxy", true);
  else if (rawTrustProxy === "false") app.set("trust proxy", false);
  else if (/^\d+$/.test(rawTrustProxy)) app.set("trust proxy", Number(rawTrustProxy));
  else app.set("trust proxy", rawTrustProxy);
  app.use(securityHeaders);
  app.use(corsOrigin);
  app.use("/api/ai/analyze-photo", express.json({ limit: "5mb" }));
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use((req, res, next) => {
    const headerId = req.headers["x-request-id"];
    const reqId = typeof headerId === "string" && headerId.trim() ? headerId.trim() : `req_${randomUUID().slice(0, 8)}`;
    res.locals.requestId = reqId;
    res.setHeader("x-request-id", reqId);
    if (process.env.NODE_ENV !== "test") {
      const startNs = process.hrtime.bigint();
      res.on("finish", () => {
        const latencyMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            level: "info",
            event: "http_request",
            requestId: reqId,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            latencyMs: Math.round(latencyMs * 100) / 100,
            actor: req.actor ?? null,
          }),
        );
      });
    }
    next();
  });
  app.use("/api", rateLimit(Number(process.env.API_RATE_LIMIT ?? 300), 60_000));
  app.use("/api", idempotencyGuard());

  if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

  app.get("/api/health", (_req, res) => {
    try {
      db.prepare("SELECT 1 AS ok").get();
      res.json({ ok: true, db: "ok" });
    } catch (err) {
      console.error("[healthcheck failed]", err);
      res.status(503).json({ ok: false, db: "error" });
    }
  });

  app.use("/api/cases", casesRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/evidence", evidenceRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api", locationsRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/handovers", handoversRouter);
  app.use("/api/contractors", contractorsRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/feedbacks", feedbacksRouter);
  app.use("/api/reports", reportsRouter);
  app.use("/api/admin/automation-settings", adminAutomationRouter);
  app.use("/api/admin/ai-skills", adminAiSkillsRouter);
  app.use("/api/admin/ai", adminAiRouter);
  app.use("/api/mcp", mcpRouter);
  app.use("/api/ai", aiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const requestId = res.locals.requestId as string | undefined;
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: err.code,
        ...(err.message ? { message: err.message } : {}),
        ...(err.details !== undefined ? { details: err.details } : {}),
        request_id: requestId,
      });
      return;
    }
    const e = err as Error;
    console.error(`[api error] request_id=${requestId ?? "unknown"}`, e);
    const isProd = process.env.NODE_ENV === "production";
    res.status(500).json({
      error: "internal_error",
      message: isProd ? "Internal server error" : (e?.message ?? "unknown"),
      request_id: requestId,
    });
  });

  return app;
}

if (process.env.NODE_ENV !== "production") {
  ensureSeedUsers();
}
const port = Number(process.env.PORT ?? 3001);
const app = createApp();
if (process.env.SKIP_SERVER_LISTEN !== "1" && process.env.NODE_ENV !== "test") {
  const server = app.listen(port, () => {
    console.log(`[api] listening on http://localhost:${port}`);
    startTelegramPolling(telegramAdapter, processIncomingBotEvents);
    startDigestScheduler();
    void refreshBotProfilesIfMissing();
  });
  const shutdown = (signal: string) => {
    console.log(`[api] received ${signal}, shutting down gracefully`);
    stopTelegramPolling();
    stopDigestScheduler();
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}
