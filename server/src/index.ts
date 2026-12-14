import express from "express";
import type { Express } from "express";
import { existsSync, mkdirSync } from "node:fs";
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
import { ensureSeedUsers } from "./services/userService.js";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(corsOrigin);
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", rateLimit(Number(process.env.API_RATE_LIMIT ?? 300), 60_000));

  if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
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

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const e = err as Error;
    console.error("[api error]", e);
    res.status(500).json({ error: "internal_error", message: e?.message ?? "unknown" });
  });

  return app;
}

ensureSeedUsers();
const port = Number(process.env.PORT ?? 3001);
const app = createApp();
if (process.env.SKIP_SERVER_LISTEN !== "1" && process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    console.log(`[api] listening on http://localhost:${port}`);
  });
}
