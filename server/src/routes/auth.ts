import { Router } from "express";
import { issueToken, revokeToken, actorFromRequest, type Role } from "../auth.js";

export const router = Router();

const ACTORS: Record<string, { actor: string; role: Role }> = {
  admin: { actor: "admin", role: "admin" },
  "admin@site.local": { actor: "admin@site.local", role: "admin" },
  pm: { actor: "pm", role: "pm" },
  "pm.chen@site.local": { actor: "pm.chen@site.local", role: "pm" },
  u_1: { actor: "u_1", role: "pm" },
  eng_1: { actor: "eng_1", role: "engineer" },
  eng_2: { actor: "eng_2", role: "engineer" },
  eng_3: { actor: "eng_3", role: "engineer" },
  eng_4: { actor: "eng_4", role: "engineer" },
  eng_5: { actor: "eng_5", role: "engineer" },
  "eng.wang@site.local": { actor: "eng.wang@site.local", role: "engineer" },
  engineer: { actor: "engineer", role: "engineer" },
  third_party: { actor: "third_party", role: "third_party" },
  "partner.chang@ext.local": { actor: "partner.chang@ext.local", role: "third_party" },
};

// POST /api/auth/login  { actor_id }
router.post("/login", (req, res) => {
  const key = String((req.body ?? {}).actor_id ?? "").trim();
  const found = ACTORS[key];
  if (!found) return res.status(401).json({ error: "invalid_actor", message: "未知的 actor" });
  const token = issueToken(found.actor);
  res.json({ data: { token, actor: found.actor, role: found.role } });
});

// POST /api/auth/logout  { token }
router.post("/logout", (req, res) => {
  revokeToken((req.body ?? {}).token);
  res.json({ data: { ok: true } });
});

// GET /api/auth/me  (Bearer token)
router.get("/me", (req, res) => {
  const info = actorFromRequest(req);
  if (!info) return res.status(401).json({ error: "unauthorized", message: "未登入" });
  res.json({ data: info });
});

export default router;
