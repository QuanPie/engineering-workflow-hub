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
  { to: "/handovers", icon: "inventory_2", labelKey: "nav.handovers", roles: ["pm", "admin"], match: (p) => p.startsWith("/handovers") },
  { to: "/engineer", icon: "engineering", labelKey: "nav.engineer", roles: ["engineer"], externalOk: true, match: (p) => p.startsWith("/engineer") },
  { to: "/tasks", icon: "task_alt", labelKey: "nav.tasks", roles: ["pm", "admin", "engineer", "contractor"], match: (p) => p.startsWith("/tasks") },
  { to: "/report", icon: "add_circle", labelKey: "nav.report", roles: ["pm", "admin", "engineer"], externalOk: true, match: (p) => p.startsWith("/report") },
  { to: "/admin", icon: "settings", labelKey: "nav.admin", roles: ["admin", "pm"], match: (p) => p.startsWith("/admin") },
];

export const ROLE_KEY: Record<UserRole, string> = {
  admin: "auth.role.admin",
  pm: "auth.role.pm",
  engineer: "auth.role.engineer",
  third_party: "auth.role.third_party",
  contractor: "auth.role.contractor",
};

export interface SubNavItem {
  to: string;
  label: string;
  icon: string;
}

export function getAdminSubItems(role: UserRole | null, t: (key: string) => string): SubNavItem[] {
  return role === "admin"
    ? [
        { to: "/admin/users", label: t("nav.adminUsers"), icon: "group" },
        { to: "/admin/permissions", label: t("nav.adminPermissions"), icon: "admin_panel_settings" },
        { to: "/admin/locations", label: t("nav.adminLocations"), icon: "location_on" },
        { to: "/admin/contractors", label: t("nav.adminContractors"), icon: "engineering" },
        { to: "/admin/feedback", label: t("nav.adminFeedback"), icon: "feedback" },
        { to: "/admin/keys", label: t("nav.adminKeys"), icon: "key" },
        { to: "/admin/automation", label: t("nav.adminAutomation"), icon: "schedule_send" },
      ]
    : [
        { to: "/admin/locations", label: t("nav.adminLocations"), icon: "location_on" },
        { to: "/admin/contractors", label: t("nav.adminContractors"), icon: "engineering" },
      ];
}

export function getExperimentalSubItems(t: (key: string) => string): SubNavItem[] {
  return [
    { to: "/admin/areas", label: t("nav.adminAreas"), icon: "architecture" },
    { to: "/admin/experimental/mcp-llm", label: t("nav.experimentalMcpLlm"), icon: "smart_toy" },
  ];
}

export function homeForRole(role: UserRole | null): string {
  if (!role) return "/login";
  if (role === "admin") return "/admin";
  if (role === "pm") return "/";
  if (role === "third_party") return "/portal";
  if (role === "contractor") return "/tasks";
  return "/engineer";
}
