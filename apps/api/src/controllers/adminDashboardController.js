// The numbers on the platform admin's first page (Ola's design, "Platform admin", section 2).
// Counts only, computed on request. The one list names the staff behind the latest high-risk
// actions, never a child.
import { settings } from "../config/platformSettings.js";
import { openCount } from "../services/supportFlags.js";
import { OPERATIONAL, REPORT_STATES } from "../services/operationalReports.js";
import { AUDIT_ACTIONS } from "../utils/audit.js";
import { attentionCounts } from "./adminUserController.js";
import { z } from "zod";
import mongoose from "mongoose";
import ArabicAttempt from "../Models/ArabicAttempt.js";
import AuditEvent from "../Models/AuditEvent.js";
import Child from "../Models/Child.js";
import ContentReport from "../Models/ContentReport.js";
import EvidenceEvent from "../Models/EvidenceEvent.js";
import Notification from "../Models/Notification.js";
import QuranAttempt from "../Models/QuranAttempt.js";
import RewardEvent from "../Models/RewardEvent.js";
import User from "../Models/User.js";
import { invalidInput } from "../middlewares/validate.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT = 5;
const countOpenReports = () => ContentReport.countDocuments(REPORT_STATES.active);

// The roles in the order of the design's chart. Children are counted apart: they have no account.
const ACCOUNT_ROLES = ["parent", "teacher", "content_admin", "reviewer", "platform_admin"];

// What changes who can do what, or takes the audit log out of the platform. Opening a child's data
// is not here: it is written for every recording that is played, so it would hide the rest.
const HIGH_RISK = [
  "role.changed",
  "user.created",
  "user.suspended",
  "user.deactivated",
  "user.reactivated",
  "user.data_exported",
  "audit.exported",
  "recovery.completed",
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
];

// The page's "Period"
const dashboardQuery = z
  .object({
    view: z.literal("overview").optional(),
    days: z
      .enum(["7", "30", "90"], { error: "Days must be 7, 30 or 90" })
      .default("7")
      .transform(Number),
  })
  .strict();

/** How many of `Model` were made in the `length` ms before `now`, and in the same time before that. */
async function newAndBefore(Model, filter, now, length) {
  const since = new Date(now.getTime() - length);
  const before = new Date(since.getTime() - length);
  const [recent, earlier] = await Promise.all([
    Model.countDocuments({ ...filter, createdAt: { $gte: since, $lt: now } }),
    Model.countDocuments({ ...filter, createdAt: { $gte: before, $lt: since } }),
  ]);
  return { recent, earlier };
}

/** Accounts that can sign in, by role, and how many of them are new since `since`. */
async function peopleByRole(since) {
  const counts = (filter) => [
    { $match: filter },
    {
      $group: {
        _id: "$role",
        total: { $sum: 1 },
        new: { $sum: { $cond: [{ $gte: ["$createdAt", since] }, 1, 0] } },
      },
    },
  ];
  const [accounts, children, newChildren] = await Promise.all([
    User.aggregate(counts({ status: "active", emailVerifiedAt: { $ne: null } })),
    Child.countDocuments({ status: "active" }),
    Child.countDocuments({ status: "active", createdAt: { $gte: since } }),
  ]);
  const found = new Map(accounts.map((row) => [row._id, row]));
  return [
    { role: "child", total: children, new: newChildren },
    ...ACCOUNT_ROLES.map((role) => ({
      role,
      total: found.get(role)?.total ?? 0,
      new: found.get(role)?.new ?? 0,
    })),
  ];
}

/**
 * The people who used the platform since `since`, by role. An account counts when it was used while
 * signed in, and it must still be open. Children have no account: one counts who learned something.
 */
async function activeByRole(since) {
  // Records are only added, so their ids are in the order of time and no index on a date is needed
  const recent = {
    _id: { $gte: mongoose.Types.ObjectId.createFromTime(Math.floor(since / 1000)) },
  };
  const learners = [{ $match: recent }, { $project: { childId: 1 } }];
  const [accounts, [children]] = await Promise.all([
    User.aggregate([
      {
        $match: {
          lastActiveAt: { $gte: since },
          status: "active",
          emailVerifiedAt: { $ne: null },
        },
      },
      { $group: { _id: "$role", total: { $sum: 1 } } },
    ]),
    RewardEvent.aggregate([
      ...learners,
      ...[EvidenceEvent, QuranAttempt, ArabicAttempt].map((Model) => ({
        $unionWith: { coll: Model.collection.name, pipeline: learners },
      })),
      { $group: { _id: "$childId" } },
      { $count: "total" },
    ]),
  ]);
  const found = new Map(accounts.map((row) => [row._id, row.total]));
  const roles = [
    { role: "child", total: children?.total ?? 0 },
    ...ACCOUNT_ROLES.map((role) => ({ role, total: found.get(role) ?? 0 })),
  ];
  return { total: roles.reduce((sum, row) => sum + row.total, 0), roles };
}

/** The latest high-risk actions, with the names of who did it and whose account it was. */
async function recentHighRisk(overview, now) {
  const events = await AuditEvent.find({ action: { $in: HIGH_RISK }, createdAt: { $lt: now } })
    .select(overview ? "action result actorId actorRole createdAt" : "")
    .sort({ createdAt: -1, _id: -1 })
    .limit(RECENT)
    .lean();
  if (overview) {
    const staff = events.filter((e) => e.actorRole === "platform_admin" && e.actorId);
    const admins = await User.find({
      _id: { $in: staff.map((e) => e.actorId) },
      role: "platform_admin",
    })
      .select("name")
      .lean();
    const names = new Map(admins.map((u) => [String(u._id), u.name]));
    return events.map((e) => ({
      ...auditSummary(e),
      by: e.actorRole === "platform_admin" ? (names.get(String(e.actorId)) ?? null) : null,
    }));
  }
  const ids = events.flatMap((event) => [event.actorId, event.targetId]).filter(Boolean);
  const users = await User.find({ _id: { $in: ids } })
    .select("name")
    .lean();
  const names = new Map(users.map((user) => [String(user._id), user.name ?? null]));
  // null when the account was deleted since
  const nameOf = (id) => names.get(String(id)) ?? null;

  return events.map(({ _id, action, result, actorId, targetType, targetId, meta, createdAt }) => ({
    id: _id,
    action,
    result,
    by: nameOf(actorId),
    account: targetType === "User" ? { id: targetId, name: nameOf(targetId) } : null,
    fromRole: meta?.fromRole ?? null,
    toRole: meta?.toRole ?? null,
    reason: meta?.reason ?? null,
    at: createdAt,
  }));
}

function auditSummary({ action, result, createdAt }) {
  return { action: AUDIT_ACTIONS.includes(action) ? action : null, result, at: createdAt };
}

async function recentAudit(now) {
  const events = await AuditEvent.find({ createdAt: { $lt: now } })
    .select("action result createdAt -_id")
    .sort({ createdAt: -1, _id: -1 })
    .limit(4)
    .lean();
  return events.map(auditSummary);
}

// Navigation never needs audit entries, notification payloads or reporter identities.
export async function getShellCounts(req, res) {
  const [openFlags, unread, openReports, newReports] = await Promise.all([
    openCount(),
    Notification.countUnread(req.user._id),
    countOpenReports(),
    // The sidebar badge: only those the Platform Admin handles
    ContentReport.countDocuments({ ...OPERATIONAL, ...REPORT_STATES.new }),
  ]);
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", unread, openReports, newReports, openFlags });
}

/** GET /admin/dashboard?days=7 */
export async function getDashboard(req, res) {
  const query = dashboardQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { days, view } = query.data;
  const overview = view === "overview";
  const now = new Date();
  const period = days * DAY_MS;

  const since = new Date(now.getTime() - period);

  const [rows, needAttention, openReports, reports, highRisk, recent, supportFlags, activeUsers] =
    await Promise.all([
      overview ? recentAudit(now) : peopleByRole(since),
      attentionCounts(),
      countOpenReports(),
      newAndBefore(ContentReport, {}, now, period),
      newAndBefore(AuditEvent, { action: { $in: HIGH_RISK } }, now, DAY_MS),
      recentHighRisk(overview, now),
      overview ? openCount() : null,
      overview ? activeByRole(since) : null,
    ]);

  res.set("Cache-Control", "no-store");
  res.status(200).json({
    status: "success",
    days,
    needAttention,
    reports: { open: openReports, new: reports.recent, newBefore: reports.earlier },
    highRisk: { last24Hours: highRisk.recent, dayBefore: highRisk.earlier, recent },
    ...(overview
      ? {
          asOf: now,
          timeZone: settings.timeZone,
          recentAudit: rows,
          activeUsers,
          supportFlags,
        }
      : { people: rows }),
  });
}
