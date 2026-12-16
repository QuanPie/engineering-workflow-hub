import { unlinkSync } from "node:fs";
import { actorFromRequest, requireActor } from "../auth.js";
import type { Request, Response, NextFunction } from "express";
import { db } from "../db.js";

export const GUEST_ACTOR = "guest_third_party";

export function isGuestReportCase(caseId: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM cases WHERE id = ? AND entered_by = ? AND status = 'new'").get(caseId, GUEST_ACTOR),
  );
}

export function sanitizeGuestCase(body: Record<string, unknown>) {
  return {
    description: body.description,
    trade_id: body.trade_id ?? null,
    symptom_id: body.symptom_id ?? null,
    priority: body.priority,
    reporter_party_id: body.reporter_party_id ?? null,
    location_detail: body.location_detail ?? null,
    status: "new",
    visibility: "shared",
    entered_by: GUEST_ACTOR,
  };
}

export function requireActorOrGuestCase(caseIdOf: (req: Request) => string) {
  return (req: Request & { file?: { originalname?: string; path?: string } }, res: Response, next: NextFunction) => {
    if (actorFromRequest(req)) return requireActor(req, res, next);
    if (isGuestReportCase(caseIdOf(req))) {
      req.actorInfo = { actor: GUEST_ACTOR, role: "third_party", external: false, display_name: null };
      return next();
    }
    if (req.file?.path) {
      try {
        unlinkSync(req.file.path);
      } catch {
        /* noop */
      }
    }
    return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
  };
}
