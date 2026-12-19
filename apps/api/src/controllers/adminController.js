import { ACCESS_REASONS } from "../validations/progressAccessValidation.js";
import Payment from "../Models/Payment.js";
import { ROLES } from "../constants/index.js";
import { SUSPEND_REASONS } from "../validations/adminUserValidation.js";
import mongoose from "mongoose";
import AuditEvent from "../Models/AuditEvent.js";
import User from "../Models/User.js";
import { recordAudit } from "../utils/audit.js";
import {
  auditEventsQuery,
  paymentActivityQuery,
  EXPORT_REASONS,
} from "../validations/adminValidation.js";

// A search by name looks at this many accounts at most, so one search stays quick
const MAX_SEARCH_ACCOUNTS = 200;

const isId = (value) => /^[0-9a-f]{24}$/i.test(value);

/**
 * `q`: the whole id of an event, of its actor or of its target; or else letters of the name or email
 * of the account that acted or was acted on. A child is found by their id only: their name is not
 * searched here.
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
  return { $or: [{ actorId: { $in: ids } }, { targetId: { $in: ids } }] };
}

// Builds the database filter from the validated query
async function buildFilter({ eventId, q, action, result, actorId, role, targetId, from, to }) {
  const filter = q ? await searchFilter(q) : {};
  if (eventId) filter._id = eventId;
  if (action) filter.action = { $eq: String(action) };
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

// Never return raw Mixed metadata, including legacy entries that predate write validation.
const fields = "createdAt action result actorId actorRole targetType targetId meta";
function safeEvent(row) {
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
  if (event.action === "audit.exported" && typeof meta?.reason === "string") {
    const code = meta.reason.split(";")[0];
    if (EXPORT_REASONS.includes(code)) safe.reason = code;
  }
  if (event.action === "report.decided" && ["fixed", "dismissed"].includes(meta?.reason))
    safe.reason = meta.reason;
  if (event.action === "settings.updated")
    for (const key of ["field", "oldValue", "newValue", "method"])
      if (typeof meta?.[key] === "string") safe[key] = meta[key];
  // The reason a teacher gave, for the platform admins
  if (event.action === "child.data_accessed" && meta?.field === "progress") {
    safe.field = "progress";
    if (ACCESS_REASONS.includes(meta.reason)) safe.reason = meta.reason;
  }
  if (["name", "meeting", "recording"].includes(meta?.field)) safe.field = meta.field;
  if (
    typeof meta?.requestId === "string" &&
    /^(?:req[-_][a-z0-9_-]{1,64}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(
      meta.requestId,
    )
  )
    safe.requestId = meta.requestId;
  return { ...event, meta: safe };
}
// A payment snapshot, separate from immutable audit events. No family or gateway fields.
export async function listPaymentActivity(req, res) {
  const { page, limit, kind, state, q, from, to } = paymentActivityQuery.parse(req.query);
  const filter = { ...(kind && { kind }), ...(state && { status: state }), ...(q && { _id: q }) };
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  const [items, total] = await Promise.all([
    Payment.find(filter)
      .select("createdAt kind status plan.key amountCents currency refundedCents")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", items, total, page, pages: Math.ceil(total / limit) });
}
// FR-ADM-002: a platform admin inspects audit events. Read-only, newest first, paginated.
// Audit events carry no child data, secrets or free text. The only thing added is the actor's name.
export async function listAuditEvents(req, res) {
  const { page, limit, ...rest } = auditEventsQuery.parse(req.query);
  const filter = await buildFilter(rest);

  const [items, total] = await Promise.all([
    AuditEvent.find(filter)
      .select(fields)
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
    items: await withActorNames(items.map(safeEvent)),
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
];

function csvCell(value) {
  let text = "";
  if (value instanceof Date) text = value.toISOString();
  else if (value && typeof value === "object" && typeof value.toHexString !== "function") {
    text = JSON.stringify(value);
  } else if (value != null) text = String(value);

  // A cell that starts like a formula would run in a spreadsheet (CSV injection): keep it as text
  if (/^(?:[\t\r\n]|\s*[=+\-@])/.test(text)) text = `'${text}`;

  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function asCsv(rows) {
  const lines = [EXPORT_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(EXPORT_COLUMNS.map((column) => csvCell(row[column])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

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
    .select(fields)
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
  res.send(format === "json" ? asJson(exported, truncated) : asCsv(exported));
}
