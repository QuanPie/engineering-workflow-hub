import { Router } from "express";
import { requireActor, requireRoles } from "../auth.js";
import { audit } from "../lib/activity.js";
import { UserError, createUser, listUsers, updateUser } from "../services/userService.js";

export const router = Router();

router.use(requireActor, requireRoles("admin"));

function handle(res: any, fn: () => unknown) {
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

router.post("/", (req: any, res) => {
  handle(res, () => {
    const id = createUser(req.body ?? {});
    audit(req.actorInfo.actor, "user", id, "user_created", null, String(req.body?.login_id ?? ""), null);
    return { id };
  });
});

router.patch("/:id", (req: any, res) => {
  handle(res, () => {
    updateUser(req.params.id, req.body ?? {}, req.actorInfo.actor);
    audit(req.actorInfo.actor, "user", req.params.id, "user_updated", null, null, null);
    return { ok: true };
  });
});

export default router;
