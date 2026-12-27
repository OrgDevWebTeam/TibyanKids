import { nameOf } from "../../billing/services/plans.js";
import { ACCESS_REASONS } from "../../progress/validation/progressAccessValidation.js";
import Payment from "../../billing/models/Payment.js";
import { ROLES } from "../../../shared/constants.js";
import { SUSPEND_REASONS } from "../validation/adminUserValidation.js";
import mongoose from "mongoose";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { aboutAction, actionsOf } from "../../../shared/security/auditCatalog.js";
import { withTargets } from "../../../shared/security/auditTargets.js";
import { asCsv } from "../../../shared/csv.js";
import {
  auditEventsQuery,
  paymentActivityQuery,
  EXPORT_REASONS,
} from "../validation/adminValidation.js";

// A search by name looks at this many accounts at most, so one search stays quick
const MAX_SEARCH_ACCOUNTS = 200;

const isId = (value) => /^[0-9a-f]{24}$/i.test(value);

/**
 * `q`: the whole id of an event, of its actor or of its target; or else letters of the name or email
 * of an account: what it did, and what was done to it, to its family and to its children. A child is
 * found by their id only: their name is not searched here.
 */
async function searchFilter(q) {
  if (isId(q)) {
    const id = new mongoose.Types.ObjectId(String(q));
    return { $or: [{ _id: id }, { actorId: id }, { targetId: id }] };
  }
  // Every sign that means something in a pattern is taken as the sign itself
  const letters = { $regex: String(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const accounts = await User.find({ $or: [{ name: letters }, { email: letters }] })
    .select("_id")
    .limit(MAX_SEARCH_ACCOUNTS)
    .lean();
  const ids = accounts.map((account) => account._id);
  const families = await Family.distinct("_id", { parentId: { $in: ids } });
  const children = await Child.distinct("_id", { familyId: { $in: families } });
  return {
    $or: [{ actorId: { $in: ids } }, { targetId: { $in: [...ids, ...families, ...children] } }],
  };
}

// Builds the database filter from the validated query
async function buildFilter(query) {
  const { eventId, q, action, category, risk, result, actorId, role, targetId, from, to } = query;
  const filter = q ? await searchFilter(q) : {};
  if (eventId) filter._id = eventId;
  if (category || risk) {
    const actions = actionsOf({ category, risk });
    filter.action = { $in: action ? actions.filter((name) => name === action) : actions };
  } else if (action) filter.action = { $eq: String(action) };
  if (result) filter.result = { $eq: String(result) };
  if (actorId) filter.actorId = { $eq: new mongoose.Types.ObjectId(String(actorId)) };
  if (role) filter.actorRole = { $eq: String(role) };
  if (targetId) filter.targetId = { $eq: new mongoose.Types.ObjectId(String(targetId)) };
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }
  return filter;
}

/**
 * Adds `actorName`: the name of the account that acted, or null (no name, the account was deleted,
 * or the system acted). Events of a child's own login carry the parent's id with the role "child":
 * they get null, so the parent's name is not shown as the child's.
 */
async function withActorNames(items) {
  const ids = [
    ...new Set(
      items
        .filter((item) => item.actorId && item.actorRole !== "child")
        .map((item) => String(item.actorId)),
    ),
  ];
  const accounts = ids.length
    ? await User.find({ _id: { $in: ids } })
        .select("name")
        .lean()
    : [];
  const names = new Map(accounts.map((account) => [String(account._id), account.name ?? null]));
  return items.map((item) => ({
    ...item,
    actorName:
      item.actorId && item.actorRole !== "child" ? (names.get(String(item.actorId)) ?? null) : null,
  }));
}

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
// A payment snapshot, separate from immutable audit events. No family or gateway fields.
export async function listPaymentActivity(req, res) {
  const { page, limit, kind, state, q, from, to } = paymentActivityQuery.parse(req.query);
  const filter = { ...(kind && { kind }), ...(state && { status: state }), ...(q && { _id: q }) };
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  const [items, total] = await Promise.all([
    Payment.find(filter)
      .select("createdAt kind status plan.key plan.name amountCents currency refundedCents")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    items: items.map((item) => ({
      ...item,
      plan: item.plan && { ...item.plan, name: item.plan.name ?? nameOf(item.plan.key) },
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
}
// FR-ADM-002: a platform admin inspects audit events. Read-only, newest first, paginated.
// Audit events carry no child data, secrets or free text. The names of the actor and the target are
// added here, as they are now (src/shared/security/auditTargets.js).
export async function listAuditEvents(req, res) {
  const { page, limit, ...rest } = auditEventsQuery.parse(req.query);
  const filter = await buildFilter(rest);

  const [items, total] = await Promise.all([
    AuditEvent.find(filter)
      .select(EVENT_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditEvent.countDocuments(filter),
  ]);

  res.set("Cache-Control", "no-store");
  res.json({
    status: "success",
    total,
    page,
    pages: Math.ceil(total / limit),
    items: await withTargets(await withActorNames(items.map(safeEvent))),
  });
}

// An export is capped, so one request cannot read the whole log at once
export const MAX_EXPORT_ROWS = 5000;

// The fields of an exported event, in both formats. Ids only, as stored: no names.
const EXPORT_COLUMNS = [
  "createdAt",
  "action",
  "result",
  "actorId",
  "actorRole",
  "targetType",
  "targetId",
  "meta",
  "category",
  "risk",
];

function asJson(rows, truncated) {
  const items = rows.map((row) =>
    Object.fromEntries(EXPORT_COLUMNS.map((column) => [column, row[column] ?? null])),
  );
  return JSON.stringify({ exportedAt: new Date(), truncated, items });
}

// FR-ADM-002 "audit view/export": the same filters, as a CSV or JSON file. Exporting the log is an
// administrative action, so it is written to the log first, with its reason. If that fails, nothing
// is exported.
export async function exportAuditEvents(req, res) {
  const { format, reason, ...filters } = req.body;
  const filter = await buildFilter(filters);

  const names = Object.keys(filters).join(",") || "none";
  await recordAudit({
    actor: req.user,
    action: "audit.exported",
    meta: { reason: `${reason}; ${format}; filters: ${names}`.slice(0, 200) },
  });

  // One more row than the cap, to know whether the export was cut short
  const rows = await AuditEvent.find(filter)
    .select(EVENT_FIELDS)
    .sort({ createdAt: -1, _id: -1 })
    .limit(MAX_EXPORT_ROWS + 1)
    .lean();
  const truncated = rows.length > MAX_EXPORT_ROWS;
  const exported = rows.slice(0, MAX_EXPORT_ROWS).map(safeEvent);

  const day = new Date().toISOString().slice(0, 10);
  res.set({
    "Content-Type":
      format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="audit-events-${day}${truncated ? "-truncated" : ""}.${format}"`,
    "Cache-Control": "no-store",
    "Access-Control-Expose-Headers": "Content-Disposition, X-Export-Truncated",
    "X-Export-Truncated": String(truncated),
  });
  res.send(format === "json" ? asJson(exported, truncated) : asCsv(EXPORT_COLUMNS, exported));
}
