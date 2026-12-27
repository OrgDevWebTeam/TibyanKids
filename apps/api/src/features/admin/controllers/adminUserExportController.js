// POST /admin/users/export: the chosen accounts as a spreadsheet file (CSV), for a platform admin who
// gave their password again. `details` is one line for each account; `activity` is what the audit log
// holds about them. No child is named, and no password, code or token is ever read.
import AppError from "../../../shared/AppError.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import User from "../../accounts/models/User.js";
import { planOfParent } from "../../billing/services/accountTypes.js";
import { nameOf } from "../../billing/services/plans.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { asCsv } from "../../../shared/csv.js";
import { ACCOUNT_ROLES } from "../validation/adminUserValidation.js";
import { MAX_EXPORT_ROWS } from "./adminController.js";
import { EVENT_FIELDS, safeEvent } from "../services/auditEvents.js";
import { asActiveAdmin, childrenOf, stateOf } from "../services/adminUsers.js";

const DETAILS = [
  "User ID",
  "Name",
  "Email",
  "Role",
  "Status",
  "Children",
  "Plan",
  "Plan status",
  "Country",
  "Email verified (UTC)",
  "Joined (UTC)",
  "Last active (UTC)",
];
const ACTIVITY = [
  "User ID",
  "Name",
  "Email",
  "Date (UTC)",
  "Activity",
  "Result",
  "Done by",
  "Reason",
  "Event ID",
];

// Named as on the Users page
const ROLE_NAMES = { reviewer: "Review admin" };

/** A code as words: "content_admin" is "Content admin", "user.suspended" is "User suspended". */
const words = (code) => {
  const text = String(code ?? "").replace(/[._]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
/** A role's name for the file. */
const roleName = (role) => ROLE_NAMES[role] ?? words(role);
/** A time that a spreadsheet reads as a date. */
const time = (date) => (date ? date.toISOString().slice(0, 19).replace("T", " ") : "");

/** The columns that say whose row it is. */
const who = (user) => ({ "User ID": user._id, Name: user.name, Email: user.email });

/** The account's details as one row. */
async function detailsOf(user) {
  const parent = user.role === "parent";
  const plan = parent ? await planOfParent(user._id) : null;
  return {
    ...who(user),
    Role: roleName(user.role),
    Status: words(stateOf(user)),
    // A parent's own children, or the ones a teacher has. Nobody else has any
    Children: parent || user.role === "teacher" ? await childrenOf(user) : "",
    Plan: plan && nameOf(plan.type).en,
    "Plan status": plan && words(plan.state),
    Country: user.country,
    "Email verified (UTC)": time(user.emailVerifiedAt),
    "Joined (UTC)": time(user.createdAt),
    "Last active (UTC)": time(user.lastActiveAt),
  };
}

/** Whether the account did it. */
const isBy = (event, user) => String(event.actorId) === String(user._id);
/** Whether it was done to the account. */
const isAbout = (event, user) =>
  event.targetType === "User" && String(event.targetId) === String(user._id);

/** What the accounts did and what was done to them, the newest first. */
async function activityOf(users) {
  const ids = users.map((user) => user._id);
  const events = await AuditEvent.find({
    // A child's own login carries the parent's id: what the child did is not the parent's activity
    actorRole: { $ne: "child" },
    $or: [{ actorId: { $in: ids } }, { targetType: "User", targetId: { $in: ids } }],
  })
    .select(EVENT_FIELDS)
    .sort({ createdAt: -1, _id: -1 })
    .limit(MAX_EXPORT_ROWS + 1)
    .lean();
  const rows = events
    .slice(0, MAX_EXPORT_ROWS)
    .map(safeEvent)
    .flatMap((event) =>
      // One line for each chosen account the event is about, or that did it
      users
        .filter((user) => isBy(event, user) || isAbout(event, user))
        .map((user) => ({
          ...who(user),
          "Date (UTC)": time(event.createdAt),
          Activity: words(event.action),
          Result: words(event.result),
          "Done by": isBy(event, user)
            ? "Account owner"
            : event.actorRole
              ? roleName(event.actorRole)
              : "System",
          Reason: words(event.meta.reason),
          "Event ID": event._id,
        })),
    );
  return { rows, truncated: events.length > MAX_EXPORT_ROWS };
}

/** Sends the chosen accounts as a file, and writes the export in the audit log. */
export async function exportUsers(req, res) {
  const { content, reason } = req.body;
  const ids = [...new Set(req.body.ids.map((id) => String(id).toLowerCase()))];
  const users = await User.find({ _id: { $in: ids }, role: { $in: ACCOUNT_ROLES } })
    .select("name email role status country emailVerifiedAt createdAt lastActiveAt")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  // Never a file that silently misses an account
  if (users.length !== ids.length) throw new AppError(404, "Account not found");

  const details = content === "details";
  const { rows, truncated } = details
    ? { rows: await Promise.all(users.map(detailsOf)), truncated: false }
    : await activityOf(users);

  // Written down for each account, before anything leaves. If that fails, nothing is exported
  await asActiveAdmin(req, async (session) => {
    for (const user of users) {
      await recordAudit({
        actor: req.user,
        action: "user.data_exported",
        target: { type: "User", id: user._id },
        meta: { reason: `${reason}; ${content}` },
        session,
      });
    }
  });

  const day = new Date().toISOString().slice(0, 10);
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="tibyan-account-${content}-${day}.csv"`,
    "Cache-Control": "no-store",
    "Access-Control-Expose-Headers": "Content-Disposition, X-Export-Truncated",
    "X-Export-Truncated": String(truncated),
  });
  // The mark at the start makes Excel read Arabic names as they are
  res.send("\uFEFF" + asCsv(details ? DETAILS : ACTIVITY, rows));
}
