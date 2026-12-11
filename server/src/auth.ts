import { randomBytes } from "node:crypto";

export type Role = "admin" | "pm" | "engineer" | "third_party";

export interface ActorInfo {
  actor: string;
  role: Role;
}

const tokens = new Map<string, string>(); // token -> actorId

export function issueToken(actorId: string): string {
  const token = `tok_${randomBytes(24).toString("hex")}`;
  tokens.set(token, actorId);
  return token;
}

export function resolveActor(token?: string): string | null {
  if (!token) return null;
  const actorId = tokens.get(token);
  return actorId ?? null;
}

export function revokeToken(token?: string): void {
  if (token) tokens.delete(token);
}

export function roleForActor(actorId: string): Role {
  if (actorId === "admin" || actorId.startsWith("admin")) return "admin";
  if (actorId === "pm" || actorId === "u_1" || actorId.startsWith("pm")) return "pm";
  if (actorId === "third_party" || actorId.startsWith("tp_") || actorId.startsWith("partner") || actorId.endsWith("@ext.local")) {
    return "third_party";
  }
  return "engineer";
}

export function actorFromRequest(req: any): ActorInfo | null {
  const h = req.headers?.authorization ?? "";
  let token: string | undefined = h.startsWith("Bearer ") ? h.slice(7) : undefined;
  if (!token) token = (req.headers?.["x-token"] as string) ?? undefined;
  if (!token && req.body && typeof req.body === "object") token = (req.body as any).token;
  const actorId = resolveActor(token);
  if (!actorId) return null;
  return { actor: actorId, role: roleForActor(actorId) };
}

export function requireActor(req: any, res: any, next: any) {
  const info = actorFromRequest(req);
  if (!info) {
    return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
  }
  (req as any).actor = info.actor;
  (req as any).actorInfo = info;
  if (req.body && typeof req.body === "object") {
    (req.body as any).changed_by = info.actor;
  }
  next();
}

export function requireRoles(...allowed: Role[]) {
  return (req: any, res: any, next: any) => {
    const info: ActorInfo | null = (req as any).actorInfo ?? actorFromRequest(req);
    if (!info) {
      return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
    }
    if (!allowed.includes(info.role)) {
      return res.status(403).json({
        error: "forbidden",
        message: `權限不足：目前角色（${info.role}）無法執行此操作`,
      });
    }
    (req as any).actor = info.actor;
    (req as any).actorInfo = info;
    if (req.body && typeof req.body === "object") {
      (req.body as any).changed_by = info.actor;
    }
    next();
  };
}
