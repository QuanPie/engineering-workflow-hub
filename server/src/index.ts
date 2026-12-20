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
import { ensureSeedUsers } from "./services/userService.js";
import { idempotencyGuard } from "./lib/idempotency.js";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(corsOrigin);
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    const headerId = req.headers["x-request-id"];
    const reqId = typeof headerId === "string" && headerId.trim() ? headerId.trim() : `req_${randomUUID().slice(0, 8)}`;
    res.locals.requestId = reqId;
    res.setHeader("x-request-id", reqId);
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

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err as Error;
    const requestId = res.locals.requestId as string | undefined;
    console.error(`[api error] request_id=${requestId ?? "unknown"}`, e);
    res.status(500).json({ error: "internal_error", message: e?.message ?? "unknown", request_id: requestId });
  });

  return app;
}

if (process.env.NODE_ENV !== "production") {
  ensureSeedUsers();
}
const port = Number(process.env.PORT ?? 3001);
const app = createApp();
if (process.env.SKIP_SERVER_LISTEN !== "1" && process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    console.log(`[api] listening on http://localhost:${port}`);
  });
}
