import { isValidAvatarConfig, type AvatarConfig } from "./config/avatarCatalog";
import type {
  AddHandoverCasesResult,
  Case,
  CaseDetail,
  DashboardStats,
  FeedbackItem,
  FeedbackListSummary,
  HandoverDetail,
  HandoverResultInput,
  HandoverSummary,
  HandoverSigner,
  HandoverCandidate,
  LocationItem,
} from "./types";



export async function api<T>(path: string, opts?: RequestInit): Promise<T> {
  const headers = new Headers(opts?.headers);
  const token = localStorage.getItem("eng_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (opts?.body && !(opts.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, { ...opts, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/login")) {
      localStorage.removeItem("eng_token");
      localStorage.removeItem("eng_actor");
      localStorage.removeItem("eng_role");
      if (typeof window !== "undefined" && window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }
    throw new Error(data?.message ?? data?.error ?? `HTTP ${res.status}`);
  }
  return data as T;
}

export type UserRole = "admin" | "pm" | "engineer" | "third_party" | "contractor";

export const saveToken = (t: string) => localStorage.setItem("eng_token", t);
export const saveActor = (a: string) => localStorage.setItem("eng_actor", a);
export const getActor = () => localStorage.getItem("eng_actor");
export const getDisplayName = () => localStorage.getItem("eng_display_name")?.trim() || localStorage.getItem("eng_actor");
export const saveRole = (r: string) => localStorage.setItem("eng_role", r);
export const getRole = (): UserRole | null => {
  const r = localStorage.getItem("eng_role");
  if (r === "admin" || r === "pm" || r === "engineer" || r === "third_party" || r === "contractor") return r;
  const actor = localStorage.getItem("eng_actor");
  if (!actor) return null;
  if (actor.startsWith("admin")) return "admin";
  if (actor === "pm" || actor === "u_1" || actor.startsWith("pm")) return "pm";
  if (actor === "third_party") return "third_party";
  return "engineer";
};
export const isExternalUser = () => localStorage.getItem("eng_external") === "1";
export const getProjectName = () => localStorage.getItem("eng_project_name") || "預設專案";
const AVATAR_CACHE_KEY = "eng_avatar_config";

export const getCachedAvatarConfig = (): AvatarConfig | null => {
  try {
    const raw = localStorage.getItem(AVATAR_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidAvatarConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

export const saveCachedAvatarConfig = (cfg: AvatarConfig | null) => {
  try {
    if (cfg && isValidAvatarConfig(cfg)) {
      localStorage.setItem(AVATAR_CACHE_KEY, JSON.stringify(cfg));
    } else {
      localStorage.removeItem(AVATAR_CACHE_KEY);
    }
  } catch {
    /* noop */
  }
};

export const clearAuth = () => {
  localStorage.removeItem("eng_external");
  localStorage.removeItem("eng_project_name");
  localStorage.removeItem("eng_token");
  localStorage.removeItem("eng_actor");
  localStorage.removeItem("eng_display_name");
  localStorage.removeItem("eng_role");
  localStorage.removeItem(AVATAR_CACHE_KEY);
};

export interface AccountUser {
  id: string;
  login_id: string;
  display_name: string | null;
  org: string | null;
  role: UserRole;
  ui_profile: "default" | "restricted" | "engineer";
  status: "active" | "disabled";
  avatar_config?: AvatarConfig | null;
  bound_channels?: string[];
}

export interface AccountUserInput {
  login_id?: string;
  display_name?: string;
  org?: string;
  role?: UserRole;
  ui_profile?: AccountUser["ui_profile"];
  status?: AccountUser["status"];
  password?: string;
}

export const listUsers = async () => (await api<{ data: AccountUser[] }>("/api/users")).data;
export const listContractorUsers = async () => (await api<{ data: AccountUser[] }>("/api/users/contractors")).data;
export const createUser = (body: AccountUserInput) =>
  api<{ data: { id: string } }>("/api/users", { method: "POST", body: JSON.stringify(body) });
export const updateUser = (id: string, body: AccountUserInput) =>
  api<{ data: { ok: boolean } }>(`/api/users/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });

export const login = async (actor_id: string, password: string) => {
  const r = await api<{
    data: {
      token: string;
      actor: string;
      role: UserRole;
      external: boolean;
      display_name: string | null;
      avatar_config?: AvatarConfig | null;
      project_name?: string;
    };
  }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ actor_id, password }),
  });
  saveToken(r.data.token);
  saveActor(r.data.actor);
  saveRole(r.data.role);
  saveCachedAvatarConfig(r.data.avatar_config ?? null);
  if (r.data.display_name) localStorage.setItem("eng_display_name", r.data.display_name);
  else localStorage.removeItem("eng_display_name");
  if (r.data.project_name) localStorage.setItem("eng_project_name", r.data.project_name);
  if (r.data.external) localStorage.setItem("eng_external", "1");
  else localStorage.removeItem("eng_external");
  if (r.data.role === "engineer") {
    localStorage.setItem("eng_id", r.data.actor);
  }
  return r.data;
};

export const getMe = () =>
  api<{
    data: {
      actor: string;
      role: UserRole;
      external: boolean;
      display_name: string | null;
      avatar_config?: AvatarConfig | null;
      project_name?: string;
    };
  }>("/api/auth/me");

export const updateMyAvatar = (avatarConfig: AvatarConfig | null) =>
  api<{ data: { user: { id: string; avatarConfig: AvatarConfig | null } } }>(
    "/api/users/me/avatar",
    {
      method: "PATCH",
      body: JSON.stringify({ avatarConfig }),
    },
  );

export const logout = async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } catch {
    /* noop */
  }
  clearAuth();
};

export const listCases = (params?: Record<string, string>) => {
  const clean: Record<string, string> = {};
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) clean[k] = v;
    }
  }
  const qs = Object.keys(clean).length ? `?${new URLSearchParams(clean)}` : "";
  return api<{ data: Case[]; count: number; total?: number; limit?: number | null; offset?: number }>(`/api/cases${qs}`);
};

export const getCase = async (id: string) => {
  const r = await api<{ data: CaseDetail }>(`/api/cases/${id}`);
  return r.data;
};

export const getDashboardStats = async () => {
  const r = await api<{ data: DashboardStats }>("/api/dashboard/stats");
  return r.data;
};

export const createCase = (
  body: Record<string, unknown>,
  opts?: { idempotencyKey?: string },
) =>
  api<{ data: Case }>("/api/cases", {
    method: "POST",
    headers: opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : undefined,
    body: JSON.stringify(body),
  });

export const assignCase = (id: string, body: Record<string, unknown>) =>
  api<{ data: Case }>(`/api/cases/${id}/assign`, { method: "POST", body: JSON.stringify(body) });

export const submitCase = (id: string, body?: Record<string, unknown>) =>
  api<{ data: Case }>(`/api/cases/${id}/submit`, { method: "POST", body: JSON.stringify(body ?? {}) });

export const internalCloseCase = (id: string, body?: Record<string, unknown>) =>
  api<{ data: Case }>(`/api/cases/${id}/internal-close`, { method: "POST", body: JSON.stringify(body ?? {}) });

export const returnCase = (id: string, body: Record<string, unknown>) =>
  api<{ data: Case }>(`/api/cases/${id}/return`, { method: "POST", body: JSON.stringify(body) });

export const handoverCase = (
  id: string,
  body: {
    result: "pass" | "fail";
    handover_id: string;
    signer_contact_id: string;
    handover_date: string;
    on_behalf_of?: string;
    rework_reason?: string;
    note?: string;
  },
) => api<{ data: Case }>(`/api/cases/${id}/handover`, { method: "POST", body: JSON.stringify(body) });

export const listHandovers = () => api<{ data: HandoverSummary[] }>("/api/handovers");
export const getHandover = (id: string) => api<{ data: HandoverDetail }>(`/api/handovers/${id}`);
export const createHandover = (body: {
  name: string;
  location_ids: string[];
  planned_date?: string;
  case_ids?: string[];
  assignee_ids?: string[];
}) =>
  api<{
    data: {
      id: string;
      name: string;
      planned_date: string | null;
      case_count: number;
      rejected?: AddHandoverCasesResult["rejected"];
      assignees: string[];
    };
  }>("/api/handovers", { method: "POST", body: JSON.stringify(body) });
export const updateHandover = (
  id: string,
  body: {
    name?: string;
    planned_date?: string | null;
    location_ids?: string[];
    transfer_location_ids?: string[];
    add_case_ids?: string[];
  },
) =>
  api<{ data: HandoverSummary }>(`/api/handovers/${id}`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteHandover = (id: string) =>
  api<{ data: { ok: boolean } }>(`/api/handovers/${id}`, { method: "DELETE" });
export const addHandoverCases = (
  id: string,
  case_ids: string[],
  options?: { add_location_ids?: string[]; transfer_location_ids?: string[] },
) =>
  api<{ data: AddHandoverCasesResult & { added_locations?: string[] } }>(`/api/handovers/${id}/cases`, {
    method: "POST",
    body: JSON.stringify({ case_ids, ...options }),
  });
export const removeHandoverCase = (id: string, caseId: string) =>
  api<{ data: { ok: boolean } }>(`/api/handovers/${id}/cases/${caseId}`, { method: "DELETE" });
export const assignHandoverEngineers = (id: string, assignee_ids: string[]) =>
  api<{ data: { ok: boolean; assignees: string[] } }>(`/api/handovers/${id}/assignees`, {
    method: "POST",
    body: JSON.stringify({ assignee_ids }),
  });
export const listHandoverSigners = () => api<{ data: HandoverSigner[] }>("/api/handovers/signers");
export const getHandoverCandidates = (locationIds: string[]) =>
  api<{ data: HandoverCandidate[] }>(`/api/handovers/candidates?location_ids=${encodeURIComponent(locationIds.join(","))}`);
export const saveHandoverDraft = (id: string, results: HandoverResultInput[]) =>
  api<{ data: { updated: number } }>(`/api/handovers/${id}/draft`, { method: "PATCH", body: JSON.stringify({ results }) });
export const completeHandoverBatch = (id: string, body: { signer_contact_id: string; handover_date: string; on_behalf_of?: string; results?: HandoverResultInput[] }) =>
  api<{ data: { updated: number; completed: boolean } }>(`/api/handovers/${id}/complete`, { method: "POST", body: JSON.stringify(body) });
export const correctHandoverCase = (handoverId: string, caseId: string, reason: string) =>
  api<{ data: { ok: boolean; handover_id: string; case_id: string; status: string; decision_id: string } }>(
    `/api/handovers/${handoverId}/cases/${caseId}/correct`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );

export const mergeCase = (id: string, body: { duplicate_of_case_id: string }) =>
  api<{ data: Case }>(`/api/cases/${id}/merge`, { method: "POST", body: JSON.stringify(body) });

export const rejectCase = (id: string, body: { action: "void" | "return"; reason: string }) =>
  api<{ data: Case }>(`/api/cases/${id}/reject`, { method: "POST", body: JSON.stringify(body) });

export const addUpdate = (id: string, body: Record<string, unknown>) =>
  api<{ data: Record<string, unknown> }>(`/api/cases/${id}/updates`, { method: "POST", body: JSON.stringify(body) });

export interface CasePdfExportOptions {
  mode?: "progress" | "closure";
  sections?: {
    basicInfo?: boolean;
    floorplanPin?: boolean;
    watermarkedPhotos?: boolean;
    publicProgress?: boolean;
    auditLogs?: boolean;
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openBlobInNewTab(blob: Blob, targetWindow?: Window | null): boolean {
  const url = URL.createObjectURL(blob);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  if (targetWindow && !targetWindow.closed) {
    targetWindow.location.href = url;
    return true;
  }
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  return Boolean(opened);
}

export async function exportCasePdfBlob(
  caseId: string,
  options: CasePdfExportOptions,
): Promise<Blob> {
  const token = localStorage.getItem("eng_token");
  const res = await fetch(`/api/reports/case/${encodeURIComponent(caseId)}/pdf`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(options),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(err.message ?? err.error ?? `HTTP ${res.status}`);
  }
  return res.blob();
}

export async function exportWeeklyPdfBlob(body: {
  case_ids: string[];
  title?: string;
}): Promise<Blob> {
  const token = localStorage.getItem("eng_token");
  const res = await fetch("/api/reports/weekly/pdf", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(err.message ?? err.error ?? `HTTP ${res.status}`);
  }
  return res.blob();
}

export const addBlocker = (id: string, body: Record<string, unknown>) =>
  api<{ data: Record<string, unknown> }>(`/api/cases/${id}/blockers`, { method: "POST", body: JSON.stringify(body) });

export const endBlocker = (id: string, blockerId: string, body?: Record<string, unknown>) =>
  api<{ data: Record<string, unknown> }>(`/api/cases/${id}/blockers/${blockerId}/end`, {
    method: "POST",
    body: JSON.stringify(body ?? {}),
  });

export const patchCase = (id: string, body: Record<string, unknown>) =>
  api<{ data: Case }>(`/api/cases/${id}`, { method: "PATCH", body: JSON.stringify(body) });

export async function uploadEvidence(opts: {
  caseId: string;
  file?: File;
  originalFile?: File;
  watermarkedFile?: File;
  phase: string;
  caption?: string;
  boardLocation?: string;
  boardSummary?: string;
  is_representative?: boolean;
}) {
  const fd = new FormData();
  if (opts.originalFile) fd.append("original_file", opts.originalFile);
  if (opts.watermarkedFile) fd.append("watermarked_file", opts.watermarkedFile);
  if (opts.file) fd.append("file", opts.file);
  else if (!opts.originalFile && opts.watermarkedFile) fd.append("file", opts.watermarkedFile);
  fd.append("case_id", opts.caseId);
  fd.append("phase", opts.phase);
  if (opts.caption) fd.append("caption", opts.caption);
  if (opts.boardLocation !== undefined) fd.append("board_location", opts.boardLocation);
  if (opts.boardSummary !== undefined) fd.append("board_summary", opts.boardSummary);
  if (opts.is_representative) fd.append("is_representative", "1");
  return api<{ data: Record<string, unknown> }>("/api/evidence/upload", { method: "POST", body: fd });
}

export async function fetchEvidenceOriginalBlob(evidenceId: string): Promise<Blob> {
  const token = localStorage.getItem("eng_token");
  const res = await fetch(`/api/evidence/${encodeURIComponent(evidenceId)}/file?variant=original`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("無法讀取原始照片");
  return res.blob();
}

export async function updateEvidenceWhiteboard(
  evidenceId: string,
  opts: { watermarkedFile: File; location: string; summary: string },
) {
  const fd = new FormData();
  fd.append("watermarked_file", opts.watermarkedFile);
  fd.append("location", opts.location);
  fd.append("summary", opts.summary);
  return api<{ data: Record<string, unknown> }>(
    `/api/evidence/${encodeURIComponent(evidenceId)}/whiteboard`,
    { method: "PUT", body: fd },
  );
}

export const updateEvidenceLink = (
  evidenceId: string,
  body: { case_id: string; phase?: string; is_representative?: boolean; caption?: string },
) => api<{ data: Record<string, unknown> }>(`/api/evidence/${evidenceId}/link`, { method: "PATCH", body: JSON.stringify(body) });

export const voidEvidence = (evidenceId: string, body: { reason: string }) =>
  api<{ data: Record<string, unknown> }>(`/api/evidence/${evidenceId}/void`, { method: "POST", body: JSON.stringify(body) });

export const unlinkEvidence = (evidenceId: string, body: { case_id: string; reason?: string }) =>
  api<{ data: Record<string, unknown> }>(`/api/evidence/${evidenceId}/unlink`, { method: "POST", body: JSON.stringify(body) });

export const listLocations = async () => {
  const r = await api<{ data: LocationItem[] }>("/api/locations");
  return r.data;
};

export const createLocation = (body: { name: string; project_id?: string; drawing_code?: string; aliases?: string; location_type?: string }) =>
  api<{ data: LocationItem }>("/api/locations", { method: "POST", body: JSON.stringify(body) });

export const updateLocation = (id: string, body: { name?: string; aliases?: string; location_type?: string }) =>
  api<{ data: LocationItem }>(`/api/locations/${id}`, { method: "PATCH", body: JSON.stringify(body) });

export const deleteLocation = (id: string) =>
  api<{ data: { id: string } }>(`/api/locations/${id}`, { method: "DELETE" });

export const attachCaseLocation = (caseId: string, body: { location_id: string; is_primary?: boolean }) =>
  api<{ data: Record<string, unknown> }>(`/api/cases/${caseId}/locations`, { method: "POST", body: JSON.stringify(body) });

export interface ContractorItem {
  id: string;
  name: string;
  contact_name: string | null;
  contact_phone: string | null;
  work_types: string[];
  created_at: string;
  updated_at: string;
}

export const listContractors = () =>
  api<{ data: ContractorItem[] }>("/api/contractors");

export const createContractor = (body: {
  name: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  work_types?: string[];
}) =>
  api<{ data: ContractorItem }>("/api/contractors", {
    method: "POST",
    body: JSON.stringify(body),
  });

export const updateContractor = (
  id: string,
  body: {
    name?: string;
    contact_name?: string | null;
    contact_phone?: string | null;
    work_types?: string[];
  }
) =>
  api<{ data: ContractorItem }>(`/api/contractors/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });

export const deleteContractor = (id: string) =>
  api<{ ok: boolean }>(`/api/contractors/${id}`, { method: "DELETE" });

export const listMyFeedbacks = () =>
  api<{ data: FeedbackItem[] }>("/api/feedbacks/mine");

export const createFeedback = (body: {
  report_type: string;
  affected_page: string;
  title: string;
  description: string;
  screenshot_name?: string | null;
}) =>
  api<{ data: FeedbackItem }>("/api/feedbacks", {
    method: "POST",
    body: JSON.stringify(body),
  });

export const listAllFeedbacks = (params?: { status?: string; report_type?: string; q?: string }) => {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.report_type) qs.set("report_type", params.report_type);
  if (params?.q) qs.set("q", params.q);
  const query = qs.toString();
  return api<{ data: FeedbackItem[]; summary: FeedbackListSummary }>(
    `/api/feedbacks${query ? `?${query}` : ""}`
  );
};

export const updateFeedback = (
  id: string,
  body: { status?: "open" | "resolved" | "completed"; admin_note?: string | null }
) =>
  api<{ data: FeedbackItem }>(`/api/feedbacks/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });

export interface UserChannelItem {
  user_id: string;
  channel: string;
  address: string | null;
  digest_frequency: string;
  line_identity_id: string | null;
  updated_at?: string;
}

export const listMyUserChannels = async () =>
  (await api<{ data: UserChannelItem[] }>("/api/notifications/user-channels")).data;

export const createChannelBindCode = async () =>
  (
    await api<{ data: { code: string; expires_at: string; cooldown_sec?: number } }>(
      "/api/notifications/bind-code",
      { method: "POST" },
    )
  ).data;

export const unbindMyUserChannel = async (platform: BotPlatform) =>
  (
    await api<{ data: { user_id: string; channel: string } }>(
      "/api/notifications/user-channels",
      {
        method: "POST",
        body: JSON.stringify({
          channel: platform,
          address: null,
          line_identity_id: null,
        }),
      },
    )
  ).data;

export type BotPlatform = "telegram" | "line";

export interface AdminGroupBindingRow {
  id: string;
  platform: BotPlatform;
  group_chat_id: string;
  group_type: "internal" | "external";
  contractor_id: string | null;
  contractor_name: string | null;
  default_actor_id: string | null;
  default_actor_name: string | null;
  active: number;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface BotChannelsStatus {
  telegram: { configured: boolean; bot_name?: string | null; bot_username?: string | null };
  line: { configured: boolean; bot_name?: string | null; basic_id?: string | null };
}

export interface AdminBindingsOverview {
  channels_status: BotChannelsStatus;
  summary: {
    bound_users: number;
    telegram_bound: number;
    line_bound: number;
    active_groups: number;
    total_groups: number;
  };
  group_bindings: AdminGroupBindingRow[];
}

export interface GroupBindingUpsertInput {
  platform: BotPlatform;
  group_chat_id: string;
  group_type: "internal" | "external";
  contractor_id?: string | null;
  default_actor_id?: string | null;
  active?: boolean;
}

export const listUserChannels = async (userId: string) =>
  (
    await api<{ data: UserChannelItem[] }>(
      `/api/notifications/user-channels?user_id=${encodeURIComponent(userId)}`,
    )
  ).data;

export const listUserChannelsWithStatus = (userId?: string) =>
  api<{
    data: UserChannelItem[];
    channels_status?: AdminBindingsOverview["channels_status"];
  }>(
    userId
      ? `/api/notifications/user-channels?user_id=${encodeURIComponent(userId)}`
      : "/api/notifications/user-channels",
  );

export const getAdminBindingsOverview = async () =>
  (await api<{ data: AdminBindingsOverview }>("/api/notifications/admin/bindings-overview")).data;

export const adminIssueUserBindCode = async (userId: string) =>
  (
    await api<{ data: { code: string; expires_at: string; cooldown_sec?: number } }>(
      `/api/notifications/admin/users/${encodeURIComponent(userId)}/bind-code`,
      { method: "POST" },
    )
  ).data;

export const adminUnbindUserChannel = (userId: string, platform: BotPlatform) =>
  api<{ data: { ok: boolean; user_id: string; platform: BotPlatform } }>(
    `/api/notifications/admin/user-channels/${encodeURIComponent(userId)}/${platform}`,
    { method: "DELETE" },
  );

export const adminTestBotPush = async (userId: string, platform: BotPlatform) =>
  (
    await api<{ data: { ok: boolean; externalMessageId?: string; error?: string } }>(
      "/api/notifications/admin/test-push",
      {
        method: "POST",
        body: JSON.stringify({ user_id: userId, platform }),
      },
    )
  ).data;

export const upsertGroupBinding = async (body: GroupBindingUpsertInput) =>
  (
    await api<{ data: AdminGroupBindingRow }>("/api/notifications/group-bindings", {
      method: "POST",
      body: JSON.stringify(body),
    })
  ).data;

export const deleteGroupBinding = (id: string) =>
  api<{ data: { ok: boolean; id: string } }>(
    `/api/notifications/group-bindings/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );

export type KeyProvider = BotPlatform | "openai" | "gemini" | "anthropic" | "ollama" | "openrouter" | "custom";

export interface BotSecretFieldStatus {
  configured: boolean;
  source: "db" | "env" | "none";
  masked_value: string | null;
  updated_at: string | null;
  updated_by_name: string | null;
}

export interface BotUrlFieldStatus {
  configured: boolean;
  source: "db" | "env" | "none";
  value: string | null;
  updated_at: string | null;
  updated_by_name: string | null;
}

export interface AiKeyProviderStatus extends BotSecretFieldStatus {
  model: string | null;
}

export interface AdminBotSettingsData {
  telegram: {
    configured: boolean;
    bot_token: BotSecretFieldStatus;
    bot_profile: { name: string | null; username: string | null } | null;
  };
  line: {
    configured: boolean;
    channel_access_token: BotSecretFieldStatus;
    channel_secret: BotSecretFieldStatus;
    bot_profile: { name: string | null; basic_id: string | null } | null;
  };
  ai: {
    openai: AiKeyProviderStatus;
    gemini: AiKeyProviderStatus;
    anthropic: AiKeyProviderStatus;
    ollama: {
      configured: boolean;
      base_url: BotUrlFieldStatus;
      api_key: BotSecretFieldStatus;
      model: string | null;
    };
    openrouter: AiKeyProviderStatus;
    custom: {
      configured: boolean;
      base_url: BotUrlFieldStatus;
      api_key: BotSecretFieldStatus;
      model: string | null;
    };
  };
}

export interface AdminBotSettingsUpdateInput {
  telegram_bot_token?: string;
  line_channel_access_token?: string;
  line_channel_secret?: string;
  openai_api_key?: string;
  openai_model?: string;
  gemini_api_key?: string;
  gemini_model?: string;
  anthropic_api_key?: string;
  anthropic_model?: string;
  ollama_base_url?: string;
  ollama_api_key?: string;
  ollama_model?: string;
  openrouter_api_key?: string;
  openrouter_model?: string;
  custom_ai_base_url?: string;
  custom_ai_api_key?: string;
  custom_ai_model?: string;
  clear_telegram?: boolean;
  clear_line?: boolean;
  clear_openai?: boolean;
  clear_gemini?: boolean;
  clear_anthropic?: boolean;
  clear_ollama?: boolean;
  clear_openrouter?: boolean;
  clear_custom?: boolean;
}

export interface BotConnectionTestResult {
  ok: boolean;
  bot_name?: string;
  bot_username?: string;
  basic_id?: string;
  detail?: string;
  models?: string[];
  error?: string;
}

export const fetchAdminAiModels = async (body: {
  provider: Exclude<KeyProvider, BotPlatform>;
  base_url?: string;
  api_key?: string;
}) =>
  (
    await api<{ data: { ok: boolean; models: string[]; error?: string } }>(
      "/api/notifications/admin/bot-settings/models",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    )
  ).data;

export const fetchAdminOllamaModels = async (body?: { base_url?: string; api_key?: string }) =>
  (
    await api<{ data: { ok: boolean; models: string[]; error?: string } }>(
      "/api/notifications/admin/bot-settings/ollama-models",
      {
        method: "POST",
        body: JSON.stringify(body ?? {}),
      },
    )
  ).data;

export const getAdminBotSettings = async () =>
  (await api<{ data: AdminBotSettingsData }>("/api/notifications/admin/bot-settings")).data;

export const updateAdminBotSettings = async (body: AdminBotSettingsUpdateInput) =>
  (
    await api<{ data: AdminBotSettingsData }>("/api/notifications/admin/bot-settings", {
      method: "PUT",
      body: JSON.stringify(body),
    })
  ).data;

export const testAdminBotSettings = async (platform: KeyProvider) =>
  (
    await api<{ data: BotConnectionTestResult }>("/api/notifications/admin/bot-settings/test", {
      method: "POST",
      body: JSON.stringify({ platform }),
    })
  ).data;

export type AiModelProvider = "openai" | "gemini" | "anthropic" | "openrouter" | "ollama" | "custom";
export type RoutableAiFeature = "photo_prefill" | "case_field_assist";
export type DispatchNotifyMode = "batched_digest" | "instant";

export interface FeatureRouteOverride {
  provider?: AiModelProvider | "";
  model?: string;
}

export type AiFeatureRoutes = Partial<Record<RoutableAiFeature, FeatureRouteOverride>>;

export interface AutomationSettingsData {
  ai_active_provider: AiModelProvider | "";
  ai_active_model: string;
  ai_vision_enabled: boolean;
  ai_local_only: boolean;
  ai_site_rules_text: string;
  ai_feature_routes: AiFeatureRoutes;
  mcp_allowed_roles: UserRole[];
  bot_dispatch_notify_mode: DispatchNotifyMode;
  bot_digest_enabled: boolean;
  bot_digest_times: string[];
  bot_digest_weekdays: number[];
  bot_emergency_instant_push: boolean;
  bot_last_digest_slot: string;
  next_scheduled_slot: string | null;
  configured_ai_providers: Array<{ provider: AiModelProvider; model: string | null }>;
}

export interface UpdateAutomationSettingsInput {
  ai_active_provider?: AiModelProvider | "";
  ai_active_model?: string;
  ai_vision_enabled?: boolean;
  ai_local_only?: boolean;
  ai_site_rules_text?: string;
  ai_feature_routes?: AiFeatureRoutes;
  mcp_allowed_roles?: UserRole[];
  bot_dispatch_notify_mode?: DispatchNotifyMode;
  bot_digest_enabled?: boolean;
  bot_digest_times?: string[];
  bot_digest_weekdays?: number[];
  bot_emergency_instant_push?: boolean;
}

export const getAutomationSettings = async () =>
  (await api<{ data: AutomationSettingsData }>("/api/admin/automation-settings")).data;

export const updateAutomationSettings = async (body: UpdateAutomationSettingsInput) =>
  (
    await api<{ data: AutomationSettingsData }>("/api/admin/automation-settings", {
      method: "PUT",
      body: JSON.stringify(body),
    })
  ).data;

export const runDigestNow = async () =>
  (
    await api<{
      ok: boolean;
      data: { processed_users: number; pushed_users: number; skipped_zero_noise: number };
    }>("/api/admin/automation-settings/run-digest-now", { method: "POST" })
  ).data;

export interface McpTokenItem {
  id: string;
  user_id: string;
  user_name?: string | null;
  name: string;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface McpCatalogResponse {
  endpoint: string;
  tools: Array<{
    name: string;
    description: string;
    annotations: {
      readOnlyHint: boolean;
      destructiveHint: boolean;
      idempotentHint: boolean;
      openWorldHint: boolean;
    };
    inputSchema: Record<string, unknown>;
  }>;
  prompts: Array<{
    name: string;
    description: string;
    arguments: Array<{ name: string; description: string; required: boolean }>;
  }>;
}

export interface AiCallLogRow {
  id: string;
  actor_id: string;
  actor_name: string | null;
  feature: string;
  provider: string | null;
  model: string | null;
  tool_name: string | null;
  args_hash: string | null;
  result_bytes: number | null;
  truncated: number;
  status: "ok" | "error" | "blocked" | "aborted";
  latency_ms: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  error_message: string | null;
  created_at: string;
}

export const getMcpAccess = async () =>
  (await api<{ data: { allowed: boolean; role: UserRole } }>("/api/mcp/access")).data;

export interface McpTokenListResponse {
  data: McpTokenItem[];
  total: number;
  limit: number;
  offset: number;
}

export const listMcpTokensPage = async (params?: {
  limit?: number;
  offset?: number;
  include_revoked?: boolean;
}) => {
  const sp = new URLSearchParams();
  if (params?.limit !== undefined) sp.set("limit", String(params.limit));
  if (params?.offset !== undefined) sp.set("offset", String(params.offset));
  if (params?.include_revoked) sp.set("include_revoked", "true");
  const qs = sp.toString();
  return api<McpTokenListResponse>(`/api/mcp/tokens${qs ? `?${qs}` : ""}`);
};

export const listMcpTokens = async () =>
  (await listMcpTokensPage({ limit: 20, offset: 0, include_revoked: false })).data;

export const createMcpToken = async (body: { name: string; expires_in_days?: number; scopes?: string[] }) =>
  (
    await api<{ data: { token: string; meta: McpTokenItem } }>("/api/mcp/tokens", {
      method: "POST",
      body: JSON.stringify(body),
    })
  ).data;

export interface McpProposalRow {
  id: string;
  tenant_id: string;
  proposal_type: "case_draft" | "dispatch_plan" | "internal_note";
  status: "pending" | "approved" | "rejected" | "expired";
  created_by_user_id: string;
  created_by_name?: string | null;
  created_by_token_id?: string | null;
  target_case_id?: string | null;
  target_case_no?: string | null;
  title: string;
  summary_text: string;
  payload: Record<string, unknown>;
  idempotency_key: string;
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  applied_result?: Record<string, unknown> | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export const listMcpProposals = async (params?: { status?: string; proposal_type?: string; limit?: number; offset?: number }) => {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.proposal_type) sp.set("proposal_type", params.proposal_type);
  if (params?.limit !== undefined) sp.set("limit", String(params.limit));
  if (params?.offset !== undefined) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  return api<{ data: McpProposalRow[]; total: number; limit: number; offset: number }>(`/api/mcp/proposals${qs ? `?${qs}` : ""}`);
};

export const getMcpProposal = async (id: string) =>
  (await api<{ data: McpProposalRow }>(`/api/mcp/proposals/${encodeURIComponent(id)}`)).data;

export const approveMcpProposal = async (id: string, overrides: Record<string, unknown> = {}) =>
  (
    await api<{ data: { id: string; status: "approved"; applied_result: Record<string, unknown> } }>(
      `/api/mcp/proposals/${encodeURIComponent(id)}/approve`,
      { method: "POST", body: JSON.stringify(overrides) },
    )
  ).data;

export const rejectMcpProposal = async (id: string, reviewNote?: string) =>
  (
    await api<{ data: { id: string; status: "rejected" } }>(
      `/api/mcp/proposals/${encodeURIComponent(id)}/reject`,
      { method: "POST", body: JSON.stringify({ review_note: reviewNote }) },
    )
  ).data;

export const revokeMcpToken = (id: string) =>
  api<{ data: { ok: boolean; id: string } }>(`/api/mcp/tokens/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

export const getMcpCatalog = async () =>
  (await api<{ data: McpCatalogResponse }>("/api/mcp/tools")).data;

export const testMcpTool = async (name: string, args: Record<string, unknown>) =>
  (
    await api<{ data: unknown; meta?: { result_bytes: number; truncated: boolean; latency_ms: number } }>(
      `/api/mcp/tools/${encodeURIComponent(name)}/test`,
      { method: "POST", body: JSON.stringify({ arguments: args }) },
    )
  );

export interface AiCallLogSummary {
  window_days: number;
  total_calls: number;
  p95_latency_ms: number;
  truncation_rate: number;
  blocked_rate: number;
  error_rate: number;
  top_tools: Array<{ tool_name: string; count: number }>;
}

export const getAiAuditLogSummary = async (days = 7) =>
  (await api<{ data: AiCallLogSummary }>(`/api/mcp/audit-logs/summary?days=${encodeURIComponent(String(days))}`)).data;

export const listAiAuditLogs = async (params?: {
  feature?: string;
  status?: string;
  provider?: string;
  limit?: number;
  offset?: number;
}) => {
  const sp = new URLSearchParams();
  if (params?.feature) sp.set("feature", params.feature);
  if (params?.status) sp.set("status", params.status);
  if (params?.provider) sp.set("provider", params.provider);
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.offset) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  return api<{ data: AiCallLogRow[]; total: number }>(`/api/mcp/audit-logs${qs ? `?${qs}` : ""}`);
};

export interface AnalyzePhotoResponse {
  ok: boolean;
  description: string | null;
  trade_id: string | null;
  symptom_id: string | null;
  priority: "urgent" | "general" | "low" | null;
  fallback_reason?: string;
}

export const analyzePhotoWithAi = (body: {
  image_base64?: string;
  mime_type?: string;
  evidence_id?: string;
  note?: string;
  trade_id?: string;
}) =>
  api<AnalyzePhotoResponse>("/api/ai/analyze-photo", {
    method: "POST",
    body: JSON.stringify(body),
  });

export interface DuplicateCandidate {
  case_id: string;
  case_no: string;
  score: number;
  band: "high" | "review" | "low";
  reasons: string[];
  status: string;
  location_detail: string | null;
  trade_id: string | null;
  description: string;
}

export interface SuggestCaseFieldsResponse {
  ok: boolean;
  trade_id: string | null;
  symptom_id: string | null;
  priority: "urgent" | "general" | "low" | null;
  improvement_method_draft: string | null;
  duplicate_candidates: DuplicateCandidate[];
  rationale: string | null;
}

export const suggestCaseFieldsWithAi = (body: { case_id: string; include_photo?: boolean }) =>
  api<SuggestCaseFieldsResponse>("/api/ai/suggest-case-fields", {
    method: "POST",
    body: JSON.stringify(body),
  });

export type AiSkillScope = "all" | "photo_prefill" | "case_field_assist" | "mcp";

export interface AiSkillItem {
  id: string;
  tenant_id: string;
  name: string;
  description: string;
  scope: AiSkillScope;
  trade_id: string | null;
  content: string;
  enabled: boolean;
  priority: number;
  is_builtin: boolean;
  builtin_key: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  included_in_budget: boolean;
  estimated_tokens: number;
}

export interface AiSkillBudgetSummary {
  usedChars: number;
  budgetChars: number;
  usedTokens: number;
  budgetTokens: number;
  overflowCount: number;
}

export interface AiSkillsListResponse {
  skills: AiSkillItem[];
  budgets: Record<AiSkillScope, AiSkillBudgetSummary>;
  trades: string[];
}

export interface AiSkillMutationInput {
  name?: string;
  description?: string;
  scope?: AiSkillScope;
  trade_id?: string | null;
  content?: string;
  enabled?: boolean;
  priority?: number;
}

export interface TestAiRouteResult {
  ok: true;
  provider: AiModelProvider;
  model: string;
  latency_ms: number;
}

export const listAiSkills = async (params?: { scope?: string; trade_id?: string; enabled?: string; archived?: string }) => {
  const sp = new URLSearchParams();
  if (params?.scope) sp.set("scope", params.scope);
  if (params?.trade_id) sp.set("trade_id", params.trade_id);
  if (params?.enabled) sp.set("enabled", params.enabled);
  if (params?.archived) sp.set("archived", params.archived);
  const qs = sp.toString();
  return (await api<{ data: AiSkillsListResponse }>(`/api/admin/ai-skills${qs ? `?${qs}` : ""}`)).data;
};

export const createAiSkill = async (body: AiSkillMutationInput) =>
  (
    await api<{ data: AiSkillItem }>("/api/admin/ai-skills", {
      method: "POST",
      body: JSON.stringify(body),
    })
  ).data;

export const updateAiSkill = async (id: string, body: AiSkillMutationInput) =>
  (
    await api<{ data: AiSkillItem }>(`/api/admin/ai-skills/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    })
  ).data;

export const resetBuiltinAiSkill = async (id: string) =>
  (
    await api<{ data: AiSkillItem }>(`/api/admin/ai-skills/${encodeURIComponent(id)}/reset`, {
      method: "POST",
    })
  ).data;

export const archiveAiSkill = async (id: string) =>
  (
    await api<{ data: { ok: true; id: string } }>(`/api/admin/ai-skills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
  ).data;

export const restoreAiSkill = async (id: string) =>
  (
    await api<{ data: AiSkillItem }>(`/api/admin/ai-skills/${encodeURIComponent(id)}/restore`, {
      method: "POST",
    })
  ).data;

export const deleteAiSkillPermanently = async (id: string) =>
  (
    await api<{ data: { ok: true; id: string } }>(`/api/admin/ai-skills/${encodeURIComponent(id)}/permanent`, {
      method: "DELETE",
    })
  ).data;

export const testAiFeatureRoute = (body: {
  feature: RoutableAiFeature;
  provider?: AiModelProvider | "";
  model?: string;
}) =>
  api<TestAiRouteResult>("/api/admin/ai/test-route", {
    method: "POST",
    body: JSON.stringify(body),
  });
