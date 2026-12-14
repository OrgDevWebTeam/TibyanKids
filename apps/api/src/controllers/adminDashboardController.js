// The numbers on the platform admin's first page (Ola's design, "Platform admin", section 2).
// Counts only, computed on request. The one list names the staff behind the latest high-risk
// actions, never a child.
import { z } from "zod";
import AuditEvent from "../Models/AuditEvent.js";
import Child from "../Models/Child.js";
import ContentReport from "../Models/ContentReport.js";
import User from "../Models/User.js";
import { invalidInput } from "../middlewares/validate.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT = 5;

// The roles in the order of the design's chart. Children are counted apart: they have no account.
const ACCOUNT_ROLES = ["parent", "teacher", "content_admin", "reviewer", "platform_admin"];

// What changes who can do what, or takes the audit log out of the platform. Opening a child's data
// is not here: it is written for every recording that is played, so it would hide the rest.
const HIGH_RISK = [
  "role.changed",
  "user.created",
  "user.suspended",
  "user.reactivated",
  "audit.exported",
];

// The page's "Period"
const dashboardQuery = z
  .object({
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
    Model.countDocuments({ ...filter, createdAt: { $gte: since } }),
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

/** The latest high-risk actions, with the names of who did it and whose account it was. */
async function recentHighRisk() {
  const events = await AuditEvent.find({ action: { $in: HIGH_RISK } })
    .sort({ createdAt: -1, _id: -1 })
    .limit(RECENT)
    .lean();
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

/** GET /admin/dashboard?days=7 */
export async function getDashboard(req, res) {
  const query = dashboardQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { days } = query.data;
  const now = new Date();
  const period = days * DAY_MS;

  const [people, pending, suspended, openReports, reports, highRisk, recent] = await Promise.all([
    peopleByRole(new Date(now.getTime() - period)),
    User.countDocuments({ status: "active", emailVerifiedAt: null }),
    User.countDocuments({ status: "suspended" }),
    ContentReport.countDocuments({ status: "open" }),
    newAndBefore(ContentReport, {}, now, period),
    newAndBefore(AuditEvent, { action: { $in: HIGH_RISK } }, now, DAY_MS),
    recentHighRisk(),
  ]);

  res.set("Cache-Control", "no-store");
  res.status(200).json({
    status: "success",
    days,
    needAttention: { total: pending + suspended, pending, suspended },
    reports: { open: openReports, new: reports.recent, newBefore: reports.earlier },
    highRisk: { last24Hours: highRisk.recent, dayBefore: highRisk.earlier, recent },
    people,
  });
}
