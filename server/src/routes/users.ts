import { Router, type Request, type Response } from "express";
import { requireActor, requireRoles } from "../auth.js";
import { audit } from "../lib/activity.js";
import {
  UserError,
  createUser,
  listContractorUsers,
  listUsers,
  updateUser,
  updateUserAvatar,
} from "../services/userService.js";

export const router = Router();

router.get("/contractors", requireActor, requireRoles("admin", "pm"), (_req, res) => {
  res.json({ data: listContractorUsers() });
});

router.patch("/me/avatar", requireActor, (req: Request, res: Response) => {
  const body = req.body;
  if (!body || typeof body !== "object" || !Object.prototype.hasOwnProperty.call(body, "avatarConfig")) {
    return res.status(400).json({ error: "invalid_avatar_config", message: "缺少 avatarConfig 欄位" });
  }
  handle(res, () => {
    const actor = req.actorInfo!.actor;
    const user = updateUserAvatar(actor, (body as Record<string, unknown>).avatarConfig);
    return { user };
  });
});

router.use(requireActor, requireRoles("admin"));

function handle(res: Response, fn: () => unknown) {
  try {
    res.json({ data: fn() });
  } catch (err) {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.code, message: err.message });
    throw err;
  }
}

router.get("/", (_req, res) => {
  res.json({ data: listUsers() });
});

router.post("/", (req: Request, res: Response) => {
  handle(res, () => {
    const id = createUser(req.body ?? {});
    const actor = req.actorInfo?.actor ?? "system";
    audit(actor, "user", id, "user_created", null, String(req.body?.login_id ?? ""), null);
    return { id };
  });
});

router.patch("/:id", (req: Request, res: Response) => {
  handle(res, () => {
    const actor = req.actorInfo?.actor ?? "system";
    updateUser(req.params.id, req.body ?? {}, actor);
    audit(actor, "user", req.params.id, "user_updated", null, null, null);
    return { ok: true };
  });
});

export default router;
