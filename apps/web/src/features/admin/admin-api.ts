import {
  type ApiError,
  type ApiFile,
  type ApiResult,
  apiDownload,
  apiRequest,
} from "@/lib/api/client";

// The platform admin's audit log (FE-14, FR-ADM-002): GET /api/v1/admin/audit-events and its CSV
// export. Platform admins only; the API refuses everyone else (403). Events are append-only.

/**
 * Every action the API records (apps/api/src/utils/audit.js), in the filter's order.
 * `account.password_changed` comes with the parent settings (Mousa's `feature/backend`).
 */
export const AUDIT_ACTIONS = [
  "role.changed",
  "user.suspended",
  "account.email_changed",
  "account.password_changed",
  "child.data_accessed",
  "child.pin_locked",
  "child.quran_level_confirmed",
  "child.deleted",
  "family.data_exported",
  "family.deleted",
  "consent.granted",
  "consent.withdrawn",
  "content.created",
  "content.updated",
  "content.version_created",
  "content.published",
  "content.archived",
  "teacher.assigned",
  "teacher.unassigned",
  "note.decided",
  "lesson.joined",
  "session.link_accessed",
  "support_flag.created",
  "support_flag.updated",
  "support_flag.noted",
  "support_flag.resolved",
  "booking.cancelled",
  "audit.exported",
  "access.denied",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditResult = "success" | "failure" | "denied";

/** An audit event as the API stores it: ids only, no names, no free text. */
export type AuditEvent = {
  _id: string;
  action: string;
  result: AuditResult;
  actorId?: string;
  actorRole?: string;
  targetType?: string;
  targetId?: string;
  /** Short text only: fromRole, toRole, reason, requestId, field. */
  meta?: Partial<Record<"fromRole" | "toRole" | "reason" | "requestId" | "field", string>>;
  createdAt: string;
};

export type AuditPage = { total: number; page: number; pages: number; items: AuditEvent[] };

/** The filters the API takes. The design's search, actor and role filters have no API yet. */
export type AuditFilters = {
  q?: string;
  action?: AuditAction;
  result?: AuditResult;
  /** ISO times; `from` only for "the last N days". */
  from?: string;
  to?: string;
};

function query(filters: AuditFilters, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams(extra);
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** A page of events, newest first (GET /api/v1/admin/audit-events). */
export function listAuditEvents(
  token: string,
  filters: AuditFilters,
  page: number,
  limit: number,
): Promise<ApiResult<AuditPage>> {
  return apiRequest<AuditPage>(
    `/api/v1/admin/audit-events${query(filters, { page: String(page), limit: String(limit) })}`,
    { token },
  );
}

/** The most rows one export holds (MAX_EXPORT_ROWS in the API); newer events come first. */
export const MAX_EXPORT_ROWS = 5000;

export type AuditExport = ApiFile & {
  /** The file's name from the API, such as audit-events-2026-12-09.csv. */
  fileName: string;
  /** True when more events matched than one export holds. */
  truncated: boolean;
};

/** The events that match the filters as a CSV file. The API records the export itself. */
export async function exportAuditEvents(
  token: string,
  filters: AuditFilters,
): Promise<ApiResult<AuditExport>> {
  const result = await apiDownload(`/api/v1/admin/audit-events/export${query(filters)}`, token);
  if (!result.ok) return result;
  const { headers } = result.data;
  const fileName =
    /filename="([^"]+)"/.exec(headers.get("Content-Disposition") ?? "")?.[1] ?? "audit-events.csv";
  return {
    ok: true,
    data: { ...result.data, fileName, truncated: headers.get("X-Export-Truncated") === "true" },
  };
}

/** The design's event types: each action's chip. */
export type AuditKind =
  "role" | "account" | "childData" | "consent" | "content" | "staff" | "access";

export function auditKind(action: string): AuditKind {
  if (action === "role.changed") return "role";
  if (action.startsWith("user.") || action.startsWith("account.")) return "account";
  if (action.startsWith("child.")) return "childData";
  if (action.startsWith("consent.")) return "consent";
  if (action.startsWith("content.")) return "content";
  if (action === "access.denied") return "access";
  return "staff";
}

/** The date range filter: the last N days up to now, or everything. */
export const AUDIT_RANGES = ["1", "7", "30", "90", "all"] as const;
export type AuditRange = (typeof AUDIT_RANGES)[number];

export function rangeFilter(range: AuditRange, now: Date): Pick<AuditFilters, "from"> {
  if (range === "all") return {};
  return { from: new Date(now.getTime() - Number(range) * 24 * 60 * 60 * 1000).toISOString() };
}

// Teacher assignments (FE-14, BE-08): GET and POST /api/v1/admin/teacher-assignments and
// PATCH /:id/end. One teacher teaches one child: the API has no classes, schools, roles in a class
// or lists of teachers and children yet. Each change is written to the audit log by the API.

export type TeacherAssignment = {
  id: string;
  teacherId: string;
  childId: string;
  familyId: string;
  assignedBy: string;
  status: "active" | "ended";
  startedAt: string;
  endedAt?: string | null;
  /** The names come with the list from the API's next version; until then the page shows ids. */
  teacherName?: string | null;
  childName?: string | null;
};

const ASSIGNMENTS = "/api/v1/admin/teacher-assignments";

/** The active assignments, newest first (the API returns at most 200). */
export function listAssignments(
  token: string,
): Promise<ApiResult<{ assignments: TeacherAssignment[] }>> {
  return apiRequest(`${ASSIGNMENTS}?status=active`, { token });
}

/** Gives a child a teacher. */
export function createAssignment(
  token: string,
  ids: { teacherId: string; childId: string },
): Promise<ApiResult<{ assignment: TeacherAssignment }>> {
  return apiRequest(ASSIGNMENTS, { method: "POST", token, body: ids });
}

/** Ends an assignment; the API cancels its weekly lessons with it. */
export function endAssignment(
  token: string,
  id: string,
): Promise<ApiResult<{ assignment: TeacherAssignment; bookingsCancelled: number }>> {
  return apiRequest(`${ASSIGNMENTS}/${encodeURIComponent(id)}/end`, { method: "PATCH", token });
}

/** A 24-character MongoDB id, the only kind the API takes. */
export const isObjectId = (value: string) => /^[a-f0-9]{24}$/i.test(value);

export type AssignProblem = "teacher" | "child" | "consent" | "duplicate" | "invalid" | "other";

/**
 * Why the API refused an assignment. It sends no error codes for these yet, only its message:
 * 404 "Teacher not found" or "Child not found", 409 "The child needs their parent's consent
 * first" or "This teacher already has this child".
 */
export function assignProblem(error: ApiError): AssignProblem {
  const message = typeof error.body?.message === "string" ? error.body.message : "";
  if (error.kind === "invalid") return "invalid";
  if (error.kind === "not-found") return /teacher/i.test(message) ? "teacher" : "child";
  if (error.kind === "conflict") return /consent/i.test(message) ? "consent" : "duplicate";
  return "other";
}
