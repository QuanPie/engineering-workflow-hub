import { Router } from "express";
import { requireActor, requireRoles } from "../auth.js";
import { AppError } from "../lib/appError.js";
import {
  archiveSkill,
  createSkill,
  listSkillsWithBudget,
  permanentlyDeleteSkill,
  resetBuiltinSkill,
  restoreSkill,
  updateSkill,
  type CreateAiSkillInput,
  type UpdateAiSkillInput,
} from "../services/aiSkillService.js";
import type { AiModelProvider } from "../services/botSettingsService.js";
import { ROUTABLE_AI_FEATURES, testFeatureRoute, type RoutableAiFeature } from "../services/llmRouterService.js";

export const router = Router();

router.get("/", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const scope = typeof req.query.scope === "string" ? req.query.scope : undefined;
    const trade_id = typeof req.query.trade_id === "string" ? req.query.trade_id : undefined;
    const enabled = typeof req.query.enabled === "string" ? req.query.enabled : undefined;
    const archived = typeof req.query.archived === "string" ? req.query.archived : undefined;
    res.json({ data: listSkillsWithBudget({ scope, trade_id, enabled, archived }) });
  } catch (err) {
    next(err);
  }
});

router.post("/", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const skill = createSkill(req.actorInfo!.actor, (req.body ?? {}) as CreateAiSkillInput);
    res.status(201).json({ data: skill });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const skill = updateSkill(req.actorInfo!.actor, String(req.params.id), (req.body ?? {}) as UpdateAiSkillInput);
    res.json({ data: skill });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/reset", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const skill = resetBuiltinSkill(req.actorInfo!.actor, String(req.params.id));
    res.json({ data: skill });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/restore", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const skill = restoreSkill(req.actorInfo!.actor, String(req.params.id));
    res.json({ data: skill });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id/permanent", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    res.json({ data: permanentlyDeleteSkill(req.actorInfo!.actor, String(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    res.json({ data: archiveSkill(req.actorInfo!.actor, String(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

export const adminAiRouter = Router();

adminAiRouter.post("/test-route", requireActor, requireRoles("admin"), async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as { feature?: string; provider?: string; model?: string };
    const feature = String(body.feature ?? "").trim();
    if (!(ROUTABLE_AI_FEATURES as readonly string[]).includes(feature)) {
      throw new AppError(422, "validation_failed", "不支援的功能路由（僅支援 photo_prefill 或 case_field_assist）");
    }
    const provider = typeof body.provider === "string" ? (body.provider.trim() as AiModelProvider | "") : undefined;
    const model = typeof body.model === "string" ? body.model.trim() : undefined;
    const result = await testFeatureRoute(req.actorInfo!.actor, {
      feature: feature as RoutableAiFeature,
      provider,
      model,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
