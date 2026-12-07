import { adminFetch, getErrorMessage } from "./client";

export interface AdminMe {
  id: string;
  email: string | null;
  role: "admin";
}

export type UserRole = "user" | "admin";

export type UserStatus = "active" | "suspended" | "deleted";

/** 基本情報のみ。一覧専用の集計フィールド（`pageCount` など）は含まない。 */
export interface UserAdminBase {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  suspendedAt: string | null;
  suspendedReason: string | null;
  suspendedBy: string | null;
  createdAt: string;
}

export interface UserAdmin extends UserAdminBase {
  pageCount: number;
}

export interface AiModelAdmin {
  id: string;
  provider: string;
  modelId: string;
  displayName: string;
  tierRequired: "free" | "pro";
  inputCostUnits: number;
  outputCostUnits: number;
  isActive: boolean;
  isSystemDefault: boolean;
  sortOrder: number;
  createdAt: string;
}

export async function getAdminMe(): Promise<AdminMe | null> {
  const res = await adminFetch("/api/admin/me");
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) return null;
    throw new Error(await getErrorMessage(res, "Failed to fetch admin info"));
  }
  return res.json();
}

export async function getAiModels(): Promise<AiModelAdmin[]> {
  const res = await adminFetch("/api/ai/admin/models");
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch AI models"));
  }
  const data = await res.json();
  return data.models ?? [];
}

export async function patchAiModel(
  id: string,
  body: Partial<
    Pick<
      AiModelAdmin,
      | "displayName"
      | "tierRequired"
      | "inputCostUnits"
      | "outputCostUnits"
      | "isActive"
      | "isSystemDefault"
      | "sortOrder"
    >
  >,
): Promise<AiModelAdmin> {
  const res = await adminFetch(`/api/ai/admin/models/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to update AI model"));
  }
  const data = await res.json();
  return data.model;
}

export async function patchAiModelsBulk(
  updates: Array<{
    id: string;
    displayName?: string;
    tierRequired?: "free" | "pro";
    isActive?: boolean;
    sortOrder?: number;
  }>,
): Promise<{ updated: number; models: AiModelAdmin[] }> {
  const res = await adminFetch("/api/ai/admin/models/bulk", {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to bulk update AI models"));
  }
  return res.json();
}

export interface SyncResultItem {
  provider: string;
  fetched: number;
  upserted: number;
  filtered?: number;
  deactivated?: number;
  pricingSource?: string;
  error?: string;
}

export interface SyncPreviewItem {
  id: string;
  provider: string;
  modelId: string;
  displayName: string;
  tierRequired: "free" | "pro";
  isActive: boolean;
}

export interface SyncPreviewResult {
  provider: string;
  toAdd: SyncPreviewItem[];
  toDeactivate: SyncPreviewItem[];
  error?: string;
}

export async function previewSyncAiModels(): Promise<SyncPreviewResult[]> {
  const res = await adminFetch("/api/ai/admin/sync-models/preview", { method: "POST" });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Preview failed"));
  }
  const data = await res.json();
  return data.results ?? [];
}

export async function syncAiModels(): Promise<SyncResultItem[]> {
  const res = await adminFetch("/api/ai/admin/sync-models", { method: "POST" });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Sync failed"));
  }
  const data = await res.json();
  return data.results ?? [];
}

export interface GetUsersParams {
  search?: string;
  status?: UserStatus;
  limit?: number;
  offset?: number;
}

export async function getUsers(params?: GetUsersParams): Promise<{
  users: UserAdmin[];
  total: number;
}> {
  const sp = new URLSearchParams();
  if (params?.search) sp.set("search", params.search);
  if (params?.status) sp.set("status", params.status);
  if (params?.limit != null) sp.set("limit", String(params.limit));
  if (params?.offset != null) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  const res = await adminFetch(`/api/admin/users${qs ? `?${qs}` : ""}`);
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch users"));
  }
  return res.json();
}

export async function patchUserRole(id: string, role: UserRole): Promise<{ user: UserAdminBase }> {
  const res = await adminFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to update user role"));
  }
  return res.json();
}

export async function suspendUser(id: string, reason?: string): Promise<{ user: UserAdminBase }> {
  const res = await adminFetch(`/api/admin/users/${encodeURIComponent(id)}/suspend`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to suspend user"));
  }
  return res.json();
}

export async function unsuspendUser(id: string): Promise<{ user: UserAdminBase }> {
  const res = await adminFetch(`/api/admin/users/${encodeURIComponent(id)}/unsuspend`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to unsuspend user"));
  }
  return res.json();
}

export interface UserImpact {
  notesCount: number;
  sessionsCount: number;
  activeSubscription: boolean;
  lastAiUsageAt: string | null;
}

export async function getUserImpact(id: string): Promise<UserImpact> {
  const res = await adminFetch(`/api/admin/users/${encodeURIComponent(id)}/impact`);
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch user impact"));
  }
  return res.json();
}

export async function deleteUser(id: string): Promise<{ user: UserAdminBase }> {
  const res = await adminFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to delete user"));
  }
  return res.json();
}

export type ApiErrorStatus = "open" | "investigating" | "resolved" | "ignored";

export const API_ERROR_STATUS_VALUES: readonly ApiErrorStatus[] = [
  "open",
  "investigating",
  "resolved",
  "ignored",
];

export type ApiErrorSeverity = "high" | "medium" | "low" | "unknown";

export const API_ERROR_SEVERITY_VALUES: readonly ApiErrorSeverity[] = [
  "high",
  "medium",
  "low",
  "unknown",
];

/** 件数バッジとフィルター初期値で共有する「未対応」扱いのステータス。 */
export const ACTIVE_API_ERROR_STATUSES: readonly ApiErrorStatus[] = ["open", "investigating"];

export interface ApiErrorSuspectedFile {
  path: string;
  reason?: string;
  line?: number;
}

export interface ApiErrorRow {
  id: string;
  sentryIssueId: string;
  fingerprint: string | null;
  title: string;
  route: string | null;
  statusCode: number | null;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  severity: ApiErrorSeverity;
  status: ApiErrorStatus;
  aiSummary: string | null;
  aiSuspectedFiles: ApiErrorSuspectedFile[] | null;
  aiRootCause: string | null;
  aiSuggestedFix: string | null;
  githubIssueNumber: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface GetApiErrorsParams {
  status?: ApiErrorStatus;
  severity?: ApiErrorSeverity;
  limit?: number;
  offset?: number;
}

export interface GetApiErrorsResponse {
  errors: ApiErrorRow[];
  total: number;
  limit: number;
  offset: number;
}

export async function getApiErrors(params?: GetApiErrorsParams): Promise<GetApiErrorsResponse> {
  const sp = new URLSearchParams();
  if (params?.status) sp.set("status", params.status);
  if (params?.severity) sp.set("severity", params.severity);
  if (params?.limit != null) sp.set("limit", String(params.limit));
  if (params?.offset != null) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  const res = await adminFetch(`/api/admin/errors${qs ? `?${qs}` : ""}`);
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch API errors"));
  }
  return res.json();
}

export async function getApiErrorById(id: string): Promise<ApiErrorRow> {
  const res = await adminFetch(`/api/admin/errors/${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch API error"));
  }
  const data: { apiError: ApiErrorRow } = await res.json();
  return data.apiError;
}

export async function patchApiErrorStatus(
  id: string,
  status: ApiErrorStatus,
): Promise<ApiErrorRow> {
  const res = await adminFetch(`/api/admin/errors/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to update API error status"));
  }
  const data: { apiError: ApiErrorRow } = await res.json();
  return data.apiError;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string;
  actorEmail: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetEmail: string | null;
  targetName: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface GetAuditLogsParams {
  actorUserId?: string;
  action?: string;
  targetType?: string;
  targetId?: string;
  /** ISO 8601。この日時を含む下限。 */
  from?: string;
  /** ISO 8601。この日時を含む上限。 */
  to?: string;
  limit?: number;
  offset?: number;
}

export async function getAuditLogs(params?: GetAuditLogsParams): Promise<{
  logs: AuditLogEntry[];
  total: number;
}> {
  const sp = new URLSearchParams();
  if (params?.actorUserId) sp.set("actorUserId", params.actorUserId);
  if (params?.action) sp.set("action", params.action);
  if (params?.targetType) sp.set("targetType", params.targetType);
  if (params?.targetId) sp.set("targetId", params.targetId);
  if (params?.from) sp.set("from", params.from);
  if (params?.to) sp.set("to", params.to);
  if (params?.limit != null) sp.set("limit", String(params.limit));
  if (params?.offset != null) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  const res = await adminFetch(`/api/admin/audit-logs${qs ? `?${qs}` : ""}`);
  if (!res.ok) {
    throw new Error(await getErrorMessage(res, "Failed to fetch audit logs"));
  }
  return res.json();
}
