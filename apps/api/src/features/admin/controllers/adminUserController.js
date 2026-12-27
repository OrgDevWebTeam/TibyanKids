// The platform admin's Users page (FR-ADM-001): find an account, suspend or deactivate it and open it
// again, delete it for good, make an account for a teacher or a staff member, and change their role. Every change is written to the
// audit log in the same transaction: no change without its audit event. No child is
// listed: a child has no account of their own.
import { summaries, flagSubjects } from "../../children/services/supportFlags.js";
import AppError from "../../../shared/AppError.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import { showProfile } from "../../teaching/services/teacherProfile.js";
import User from "../../accounts/models/User.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { AUDIT_ACTIONS, ROUTINE_ACTIONS } from "../../../shared/security/auditCatalog.js";
import { PARENT_ACCOUNTS, planOfParent } from "../../billing/services/accountTypes.js";
import { nameOf } from "../../billing/services/plans.js";
import { STAFF_ROLES, listUsersQuery } from "../validation/adminUserValidation.js";
import {
  TERMS,
  FIELDS,
  STATE_FILTERS,
  view,
  searchFilter,
  attentionCounts,
  userId,
  childrenOf,
  comingSessions,
} from "../services/adminUsers.js";

/** How many parents there are, and how many need attention. */
async function customerCounts() {
  const [accounts, attention] = await Promise.all([
    User.countDocuments(PARENT_ACCOUNTS),
    attentionCounts(PARENT_ACCOUNTS.role),
  ]);
  return { accounts, needAttention: attention.total };
}

/** How many accounts each staff role has. */
async function staffCounts() {
  const counts = await User.aggregate([
    { $match: { role: { $in: STAFF_ROLES } } },
    { $group: { _id: "$role", count: { $sum: 1 } } },
  ]);
  const roleCounts = Object.fromEntries(
    STAFF_ROLES.map((role) => [role, counts.find((c) => c._id === role)?.count ?? 0]),
  );
  return { roleCounts, accounts: counts.reduce((sum, row) => sum + row.count, 0) };
}

/** GET /admin/users?search=&role=&status=&page=&limit=, the newest accounts first. */
export async function listUsers(req, res) {
  const query = listUsersQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { search, role, status, page, limit, scope } = query.data;
  const staff = scope === "staff";
  const customers = scope === "customers";

  const filter = {
    ...(search ? searchFilter(String(search)) : {}),
    ...(role ? { role: { $eq: String(role) } } : staff ? { role: { $in: STAFF_ROLES } } : {}),
    ...(customers ? PARENT_ACCOUNTS : {}),
    ...(status ? STATE_FILTERS[status] : {}),
  };
  if (query.data.flag) {
    const ids = await flagSubjects(query.data.flag);
    filter.$and = [{ _id: query.data.flag === "none" ? { $nin: ids } : { $in: ids } }];
  }
  const [users, total, counts] = await Promise.all([
    User.find(filter)
      .select(FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    customers ? customerCounts() : staff ? staffCounts() : null,
  ]);
  const flags = scope ? await summaries(users.map((u) => u._id)) : null;
  res
    .set("Cache-Control", "no-store")
    .status(200)
    .json({
      status: "success",
      total,
      page,
      pages: Math.ceil(total / limit),
      ...counts,
      users: users.map((u) => ({
        ...view(u),
        ...(flags ? { flags: flags.get(String(u._id)) ?? [] } : {}),
      })),
    });
}

/** A staff member's history and, for a teacher, their children and sessions. */
async function staffDetails(user) {
  const target = { targetType: "User", targetId: user._id };
  const [events, creation, profile, groups] = await Promise.all([
    AuditEvent.find({
      $or: [target, { actorId: user._id, actorRole: { $in: STAFF_ROLES } }],
      action: { $in: AUDIT_ACTIONS, $nin: ROUTINE_ACTIONS },
    })
      .sort({ createdAt: -1, _id: -1 })
      .select("action result createdAt -_id")
      .limit(5)
      .lean(),
    AuditEvent.findOne({
      ...target,
      action: "user.created",
      result: "success",
      actorRole: "platform_admin",
    })
      .select("actorId")
      .lean(),
    user.role === "teacher" ? showProfile(user) : null,
    user.role === "teacher" ? comingSessions(user._id) : 0,
  ]);
  const inviter = creation?.actorId
    ? await User.findOne({ _id: creation.actorId, role: { $in: STAFF_ROLES } })
        .select("name")
        .lean()
    : null;
  return {
    activity: events,
    invitedBy: inviter?.name ?? null,
    upcomingGroups: groups,
    profile: profile
      ? {
          nationality: profile.nationality,
          subjects: profile.subjects,
          yearsOfExperience: profile.yearsOfExperience,
          experiences: profile.experiences,
          qualifications: profile.qualifications,
          heldThisWeek: null,
        }
      : null,
  };
}

/** GET /admin/users/:id */
export async function getUser(req, res) {
  const user = await User.findOne({ _id: { $eq: userId(req) } })
    .select(FIELDS + TERMS)
    .lean();
  const staff = req.query.scope === "staff";
  const customer = req.query.scope === "customers";
  if (
    !user ||
    (staff && !STAFF_ROLES.includes(user.role)) ||
    (customer && user.role !== PARENT_ACCOUNTS.role)
  )
    throw new AppError(404, "Account not found");
  res
    .set("Cache-Control", "no-store")
    .status(200)
    .json({
      status: "success",
      user: {
        ...view(user),
        ...(staff ? await staffDetails(user) : {}),
        ...(customer ? { plan: await namedPlan(user._id) } : {}),
        ...(staff || customer
          ? { flags: (await summaries([user._id])).get(String(user._id)) ?? [] }
          : {}),
        children: await childrenOf(user),
        // What the parent agreed to at sign-up. null: no record of it. Nobody else is asked
        ...(user.role === "parent" && {
          terms: user.termsAcceptedAt
            ? { version: user.termsAcceptedVersion ?? null, at: user.termsAcceptedAt }
            : null,
          childConsentAt: user.childConsentAt ?? null,
        }),
      },
    });
}

/** The parent's plan with its name. */
async function namedPlan(parentId) {
  const plan = await planOfParent(parentId);
  return { ...plan, name: nameOf(plan.type) };
}
