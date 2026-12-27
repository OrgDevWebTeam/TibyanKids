import { nameOf } from "../../billing/services/plans.js";
import Payment from "../../billing/models/Payment.js";
import mongoose from "mongoose";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { actionsOf } from "../../../shared/security/auditCatalog.js";
import { withTargets } from "../../../shared/security/auditTargets.js";
import { asCsv } from "../../../shared/csv.js";
import { auditEventsQuery, paymentActivityQuery } from "../validation/adminValidation.js";
import { EVENT_FIELDS, safeEvent } from "../services/auditEvents.js";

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
