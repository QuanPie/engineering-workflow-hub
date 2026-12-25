import type {
  AddHandoverCasesResult,
  Case,
  CaseCommentItem,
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
  MentionCandidate,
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
export const clearAuth = () => {
  localStorage.removeItem("eng_external");
  localStorage.removeItem("eng_project_name");
  localStorage.removeItem("eng_token");
  localStorage.removeItem("eng_actor");
  localStorage.removeItem("eng_role");
};

export interface AccountUser {
  id: string;
  login_id: string;
  display_name: string | null;
  org: string | null;
  role: UserRole;
  ui_profile: "default" | "restricted" | "engineer";
  status: "active" | "disabled";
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
  const r = await api<{ data: { token: string; actor: string; role: UserRole; external: boolean; display_name: string | null; project_name?: string } }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ actor_id, password }),
  });
  saveToken(r.data.token);
  saveActor(r.data.actor);
  saveRole(r.data.role);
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
  api<{ data: { actor: string; role: UserRole; external: boolean; display_name: string | null; project_name?: string } }>("/api/auth/me");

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

export const listCaseComments = async (id: string) =>
  (await api<{ data: CaseCommentItem[] }>(`/api/cases/${encodeURIComponent(id)}/comments`)).data;

export const listMentionCandidates = async (id: string, visibility: "public" | "internal") =>
  (
    await api<{ data: MentionCandidate[] }>(
      `/api/cases/${encodeURIComponent(id)}/mention-candidates?visibility=${encodeURIComponent(visibility)}`,
    )
  ).data;

export const createCaseComment = async (
  id: string,
  body: { body: string; visibility: "public" | "internal"; mentioned_user_ids?: string[] },
) =>
  (
    await api<{ data: CaseCommentItem }>(`/api/cases/${encodeURIComponent(id)}/comments`, {
      method: "POST",
      body: JSON.stringify(body),
    })
  ).data;

export const updateCaseComment = async (
  id: string,
  commentId: string,
  body: { body: string; mentioned_user_ids?: string[] },
) =>
  (
    await api<{ data: CaseCommentItem }>(
      `/api/cases/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    )
  ).data;

export const deleteCaseComment = async (id: string, commentId: string) =>
  api<{ data: { ok: boolean; id: string; deleted_at: string } }>(
    `/api/cases/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE" },
  );

export interface CasePdfExportOptions {
  mode?: "progress" | "closure";
  sections?: {
    basicInfo?: boolean;
    floorplanPin?: boolean;
    watermarkedPhotos?: boolean;
    publicProgress?: boolean;
    publicComments?: boolean;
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
}

export const listMyUserChannels = async () =>
  (await api<{ data: UserChannelItem[] }>("/api/notifications/user-channels")).data;

export const createChannelBindCode = async () =>
  (
    await api<{ data: { code: string; expires_at: string } }>(
      "/api/notifications/bind-code",
      { method: "POST" },
    )
  ).data;
