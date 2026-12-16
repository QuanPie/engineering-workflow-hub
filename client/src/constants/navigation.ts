import type { UserRole } from "../api";

export interface NavItem {
  to: string;
  icon: string;
  labelKey: string;
  roles: UserRole[];
  match: (p: string) => boolean;
  externalOk?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", icon: "home", labelKey: "nav.home", roles: ["pm", "admin"], match: (p) => p === "/" },
  { to: "/cases", icon: "assignment", labelKey: "nav.cases", roles: ["pm", "admin"], match: (p) => p.startsWith("/cases") },
  { to: "/map", icon: "map", labelKey: "nav.map", roles: ["pm", "admin"], match: (p) => p.startsWith("/map") },
  { to: "/engineer", icon: "engineering", labelKey: "nav.engineer", roles: ["engineer"], externalOk: true, match: (p) => p.startsWith("/engineer") },
  { to: "/tasks", icon: "task_alt", labelKey: "nav.tasks", roles: ["engineer"], match: (p) => p.startsWith("/tasks") },
  { to: "/report", icon: "add_circle", labelKey: "nav.report", roles: ["pm", "admin", "engineer"], externalOk: true, match: (p) => p.startsWith("/report") },
  { to: "/admin", icon: "settings", labelKey: "nav.admin", roles: ["admin", "pm"], match: (p) => p.startsWith("/admin") },
];

const ACTOR_DISPLAY_NAMES: Record<string, string> = {
  eng_1: "王大明",
  eng_2: "李小華",
  eng_3: "張志豪",
  eng_4: "陳建宏",
  eng_5: "林家豪",
  engineer: "王大明",
  pm_1: "陳專案",
  pm: "陳專案",
  admin_1: "系統管理員",
  admin: "系統管理員",
  third_party: "第三方單位",
};

export function formatActorName(actor: string): string {
  return ACTOR_DISPLAY_NAMES[actor] ?? actor;
}

export const ROLE_KEY: Record<UserRole, string> = {
  admin: "auth.role.admin",
  pm: "auth.role.pm",
  engineer: "auth.role.engineer",
  third_party: "auth.role.third_party",
};

export function homeForRole(role: UserRole | null): string {
  if (!role) return "/login";
  if (role === "admin") return "/admin";
  if (role === "pm") return "/";
  if (role === "third_party") return "/portal";
  return "/engineer";
}
