import { Router } from "express";
import { requireActor, requireRoles } from "../auth.js";
import {
  getAutomationSettings,
  runDigestForAllBoundUsers,
  updateAutomationSettings,
  type UpdateAutomationSettingsInput,
} from "../services/digestSchedulerService.js";

export const router = Router();

router.get("/", requireActor, requireRoles("admin"), (_req, res) => {
  res.json({ data: getAutomationSettings() });
});

router.put("/", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const actorId = req.actorInfo!.actor;
    const body = (req.body ?? {}) as UpdateAutomationSettingsInput;
    res.json({ data: updateAutomationSettings(actorId, body) });
  } catch (err) {
    next(err);
  }
});

router.post("/run-digest-now", requireActor, requireRoles("admin"), async (_req, res, next) => {
  try {
    const result = await runDigestForAllBoundUsers();
    res.json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
});
