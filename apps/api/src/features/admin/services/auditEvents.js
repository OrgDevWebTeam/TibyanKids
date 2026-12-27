import { ACCESS_REASONS } from "../../progress/validation/progressAccessValidation.js";
import { ROLES } from "../../../shared/constants.js";
import { SUSPEND_REASONS } from "../validation/adminUserValidation.js";
import { aboutAction } from "../../../shared/security/auditCatalog.js";
import { EXPORT_REASONS } from "../validation/adminValidation.js";

// Reasons our own code writes, and nothing a person typed
const CODES = [
  "wrong_password",
  "unknown_email",
  "wrong_code",
  "suspended",
  "deactivated",
  "withdrawn",
  "approval_undone",
  "activated",
  "shared_login",
];

const WORDS = {
  "email not verified": "email_not_verified",
  "Self-approval": "self_approval",
  "session recording": "session_recording",
  "support flag": "support_flag",
};

// Where `field` holds the names of what changed, never what was written there
const CHANGED = [
  "account.updated",
  "child.updated",
  "teacher.profile_updated",
  "content.updated",
  "competency.updated",
];

const PLAIN = [
  "account.registered",
  "account.signed_in",
  "account.notifications_updated",
  "billing.payment_received",
  "billing.payment_failed",
  "billing.method_removed",
  "billing.plan_changed",
  "billing.plan_ended",
  "billing.cancelled",
  "billing.paused",
  "billing.resumed",
  "billing.coupon_added",
  "billing.coupon_removed",
  "coupon.used",
  "recordings.expired",
];

const ROUTE = /^(wrong password: )?((?:GET|POST|PUT|PATCH|DELETE) \/[\w/-]*)( \(locked\))?$/;

/** What more can be said about an event, from its meta. Everything is checked, old entries too. */
function detailsOf(action, meta) {
  const more = {};
  const reason = typeof meta.reason === "string" ? meta.reason : "";
  if (CODES.includes(reason)) more.reason = reason;
  if (Object.hasOwn(WORDS, reason)) more.reason = WORDS[reason];
  if (action === "access.denied") {
    const [, password, route] = ROUTE.exec(reason) ?? [];
    if (route) {
      more.route = route;
      more.reason = password ? "wrong_password" : "not_permitted";
    }
  }
  if (action === "booking.cancelled") {
    const [, date] = /^one lesson, (\d{4}-\d{2}-\d{2})$/.exec(reason) ?? [];
    if (date) more.date = date;
  }
  if (["teacher.assigned", "teacher.unassigned", "teacher.review_chosen"].includes(action)) {
    const [, teacherId] = /\bteacher ([0-9a-f]{24})\b/.exec(reason) ?? [];
    if (teacherId) more.teacherId = teacherId;
  }
  if (CHANGED.includes(action) && /^[A-Za-z][\w.]*(,[A-Za-z][\w.]*)*$/.test(meta.field ?? ""))
    more.field = meta.field;
  if (PLAIN.includes(action))
    for (const key of ["field", "oldValue", "newValue", "method"])
      if (typeof meta[key] === "string") more[key] = meta[key];
  return more;
}

// Never return raw Mixed metadata, including legacy entries that predate write validation.
export const EVENT_FIELDS = "createdAt action result actorId actorRole targetType targetId meta";

/** An audit event with only the details an admin may read. */
export function safeEvent(row) {
  const { meta = {}, ...event } = row;
  const safe = {};
  if (event.actorRole === "child") delete event.actorId;
  if (ROLES.includes(meta?.fromRole)) safe.fromRole = meta.fromRole;
  if (ROLES.includes(meta?.toRole)) safe.toRole = meta.toRole;
  if (
    SUSPEND_REASONS.includes(meta?.reason) ||
    ["owner_required", "support child search", "admin child search"].includes(meta?.reason)
  )
    safe.reason = meta.reason;
  if (
    ["audit.exported", "user.data_exported"].includes(event.action) &&
    typeof meta?.reason === "string"
  ) {
    const code = meta.reason.split(";")[0];
    if (EXPORT_REASONS.includes(code)) safe.reason = code;
  }
  if (event.action === "report.decided" && ["fixed", "dismissed"].includes(meta?.reason))
    safe.reason = meta.reason;
  if (
    [
      "settings.updated",
      "plans.updated",
      "coupon.created",
      "coupon.turned_off",
      "coupon.turned_on",
      "coupon.deleted",
      "payments.updated",
      "payment.refunded",
      "subscription.plan_changed",
      "subscription.cancelled",
    ].includes(event.action)
  )
    for (const key of ["field", "oldValue", "newValue", "method"])
      if (typeof meta?.[key] === "string") safe[key] = meta[key];
  // The reason a teacher gave, for the platform admins
  if (event.action === "child.data_accessed" && meta?.field === "progress") {
    safe.field = "progress";
    if (ACCESS_REASONS.includes(meta.reason)) safe.reason = meta.reason;
  }
  Object.assign(safe, detailsOf(event.action, meta ?? {}));
  if (["name", "meeting", "recording"].includes(meta?.field)) safe.field = meta.field;
  if (
    typeof meta?.requestId === "string" &&
    /^(?:req[-_][a-z0-9_-]{1,64}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(
      meta.requestId,
    )
  )
    safe.requestId = meta.requestId;
  return { ...event, ...aboutAction(event.action), meta: safe };
}
