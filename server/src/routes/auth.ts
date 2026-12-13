import { Router } from "express";
import { issueToken, revokeToken, actorFromRequest } from "../auth.js";
import { effectiveRole, findUserByLogin, isExternalEngineer, verifyPassword } from "../services/userService.js";

export const router = Router();

router.post("/login", (req, res) => {
  const loginId = String((req.body ?? {}).actor_id ?? "").trim();
  const password = String((req.body ?? {}).password ?? "");
  const user = loginId ? findUserByLogin(loginId) : undefined;
  if (!user || user.status !== "active" || !verifyPassword(password, user.password_hash)) {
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
    },
  });
});

router.post("/logout", (req, res) => {
  revokeToken((req.body ?? {}).token);
  res.json({ data: { ok: true } });
});

router.get("/me", (req, res) => {
  const info = actorFromRequest(req);
  if (!info) return res.status(401).json({ error: "unauthorized", message: "未登入" });
  res.json({ data: info });
});

export default router;
