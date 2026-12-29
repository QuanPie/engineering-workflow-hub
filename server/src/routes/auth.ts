import { Router } from "express";
import { issueToken, revokeToken, actorFromRequest, requireActor, tokenFromRequest } from "../auth.js";
import { parseAvatarConfigJson } from "../lib/avatarCatalog.js";
import { rateLimit } from "../security.js";
import { resolveProjectName } from "../services/evidenceService.js";
import { effectiveRole, findUserByLogin, isExternalEngineer, verifyPasswordAsync } from "../services/userService.js";

export const router = Router();

router.post("/login", rateLimit(Number(process.env.LOGIN_RATE_LIMIT ?? 10), 15 * 60_000), async (req, res, next) => {
  try {
    const loginId = String((req.body ?? {}).actor_id ?? "").trim();
    const password = String((req.body ?? {}).password ?? "");
    const user = loginId ? findUserByLogin(loginId) : undefined;
    if (!user || user.status !== "active" || !(await verifyPasswordAsync(password, user.password_hash))) {
      return res.status(401).json({ error: "invalid_credentials", message: "帳號或密碼錯誤，或帳號已停用" });
    }
    const token = issueToken(user.id);
    res.json({
      data: {
        token,
        actor: user.id,
        role: effectiveRole(user),
        external: isExternalEngineer(user),
        display_name: user.display_name,
        avatar_config: parseAvatarConfigJson(user.avatar_config_json),
        project_name: resolveProjectName(),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", requireActor, (req, res) => {
  revokeToken(tokenFromRequest(req));
  res.json({ data: { ok: true } });
});

router.get("/me", (req, res) => {
  const info = actorFromRequest(req);
  if (!info) return res.status(401).json({ error: "unauthorized", message: "未登入" });
  res.json({ data: { ...info, project_name: resolveProjectName() } });
});

export default router;
