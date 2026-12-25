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
  "child.arabic_level_confirmed",
  "child.level_assigned",
  "child.surah_memorized",
  "quran_plan.saved",
  "quran_plan.cleared",
  "arabic_plan.saved",
  "arabic_plan.cleared",
  "planet_order.saved",
  "reference_recitation.uploaded",
  "arabic_item.saved",
  "arabic_item.deleted",
  "arabic_voice.approved",
  "quran_lesson.repeat_requested",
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
  "content.deleted",
  "teacher.assigned",
  "teacher.review_chosen",
  "teacher.unassigned",
  "note.decided",
  "lesson.joined",
  "session.link_accessed",
  "support_flag.created",
  "support_flag.updated",
  "support_flag.noted",
  "support_flag.resolved",
  "recovery.started",
  "recovery.identity_checked",
  "recovery.completed",
  "recovery.stopped",
  "booking.cancelled",
  "audit.exported",
  "settings.updated",
  "subscription.plan_changed",
  "subscription.cancelled",
  "plans.updated",
  "coupon.created",
  "coupon.turned_off",
  "coupon.turned_on",
  "coupon.deleted",
  "payments.updated",
  "payment.refunded",
  "access.denied",
  "account.password_reset",
  "account.google_linked",
  "weekly_value.updated",
  "content.submitted",
  "content.approved",
  "content.rejected",
  "content.reviewer_changed",
  "content.reported",
  "content.report_decided",
  "report.submitted",
  "report.decided",
  "report.assigned",
  "child.login_created",
  "child.signed_in",
  "child.signed_out",
  "billing.plan_changed",
  "billing.cancelled",
  "billing.paused",
  "billing.resumed",
  "billing.coupon_added",
  "billing.coupon_removed",
  "billing.method_added",
  "billing.method_removed",
  "group_session.cancelled",
  "user.created",
  "user.deactivated",
  "user.reactivated",
  "user.data_exported",
  "user.invite_resent",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditResult = "success" | "failure" | "denied";

/** An audit event with the authorized actor display name. */
export type AuditEvent = {
  _id: string;
  action: string;
  result: AuditResult;
  actorId?: string;
  actorRole?: string;
  actorName?: string | null;
  targetType?: string;
  targetId?: string;
  /** Short text only: fromRole, toRole, reason, requestId, field. */
  meta?: Partial<
    Record<
      "fromRole" | "toRole" | "reason" | "requestId" | "field" | "oldValue" | "newValue" | "method",
      string
    >
  >;
  createdAt: string;
};

export type AuditPage = { total: number; page: number; pages: number; items: AuditEvent[] };

/** Shared filters for listing and exporting. */
export type AuditFilters = {
  q?: string;
  role?: string;
  eventId?: string;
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

/** The events that match the filters as a CSV or JSON file. The API records the export itself. */
export async function exportAuditEvents(
  token: string,
  filters: AuditFilters,
  options: { format: string; reason: string; password: string; confirmationId: string },
): Promise<ApiResult<AuditExport>> {
  const result = await apiDownload("/api/v1/admin/audit-events/export", token, {
    ...filters,
    ...options,
  });
  return asExport(result, "audit-events.csv");
}

function asExport(result: ApiResult<ApiFile>, fallbackName: string): ApiResult<AuditExport> {
  if (!result.ok) return result;
  const { headers } = result.data;
  const fileName =
    /filename="([^"]+)"/.exec(headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName;
  return {
    ok: true,
    data: { ...result.data, fileName, truncated: headers.get("X-Export-Truncated") === "true" },
  };
}

/** What an account export is about: who the accounts are, or what the audit log holds on them. */
export type AccountExport = {
  ids: string[];
  content: "details" | "activity";
  reason: string;
};

/** The chosen accounts as a CSV file (POST /admin/users/export). The API records it. */
export async function exportAccounts(
  token: string,
  values: AccountExport,
  confirmation: { password: string; confirmationId: string },
): Promise<ApiResult<AuditExport>> {
  const result = await apiDownload("/api/v1/admin/users/export", token, {
    ...values,
    ...confirmation,
  });
  return asExport(result, "tibyan-accounts.csv");
}

/** Hands a downloaded file to the browser to save. */
export function saveExport({ blob, fileName }: Pick<AuditExport, "blob" | "fileName">) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers cancel the download when its address goes away in the same moment.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type Charge = {
  _id: string;
  createdAt: string;
  plan?: { key: string; name?: { en: string; ar: string } };
  status: string;
  kind: string;
  amountCents: number;
  currency: string;
  refundedCents?: number;
};
export type ChargePage = Omit<AuditPage, "items"> & { items: Charge[] };
export function listCharges(
  token: string,
  filters: { from?: string; to?: string; q?: string; kind?: string; state?: string },
  page: number,
  limit: number,
) {
  return apiRequest<ChargePage>(
    "/api/v1/admin/audit-events/payments" +
      query(filters, { page: String(page), limit: String(limit) }),
    { token },
  );
}
/** The design's event types: each action's chip. */
export type AuditKind =
  "role" | "account" | "childData" | "consent" | "content" | "staff" | "access";

export function auditKind(action: string): AuditKind {
  if (action === "role.changed") return "role";
  if (action.startsWith("user.") || action.startsWith("account.") || action.startsWith("recovery."))
    return "account";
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
