// The platform admin's Users page (FR-ADM-001): find an account, suspend or deactivate it and open it
// again, delete it for good, make an account for a teacher or a staff member, and change their role. Every change is written to the
// audit log in the same transaction: no change without its audit event. No child is
// listed: a child has no account of their own.
import { settings } from "../../../shared/settings/platformSettings.js";
import { summaries, flagSubjects } from "../../children/services/supportFlags.js";
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import AuditEvent from "../../../shared/models/AuditEvent.js";
import { showProfile } from "../../teaching/services/teacherProfile.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import Booking from "../../teaching/models/Booking.js";
import GroupSession from "../../teaching/models/GroupSession.js";
import TeacherAssignment from "../../teaching/models/TeacherAssignment.js";
import User from "../../accounts/models/User.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { mailAccountStatus } from "../../../shared/email/accountMails.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { AUDIT_ACTIONS, ROUTINE_ACTIONS } from "../../../shared/security/auditCatalog.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import {
  closeFamily,
  deleteFamilyRecords,
  deleteUserRecords,
  removeTeacherPhoto,
} from "../../accounts/services/deleteAccount.js";
import { sendResetCode } from "../../accounts/controllers/passwordResetController.js";
import { PARENT_ACCOUNTS, planOfParent } from "../../billing/services/accountTypes.js";
import { nameOf } from "../../billing/services/plans.js";
import { STAFF_ROLES, ACCOUNT_ROLES, listUsersQuery } from "../validation/adminUserValidation.js";

const TERMS = " termsAcceptedVersion termsAcceptedAt childConsentAt";
const FIELDS = "name email role status emailVerifiedAt createdAt lastActiveAt";

/** suspended, deactivated, pending (the email is not verified, so no sign-in yet) or active. */
export function stateOf(user) {
  if (user.status !== "active") return user.status;
  return user.emailVerifiedAt ? "active" : "pending";
}

export const STATE_FILTERS = {
  suspended: { status: "suspended" },
  deactivated: { status: "deactivated" },
  pending: { status: "active", emailVerifiedAt: null },
  active: { status: "active", emailVerifiedAt: { $ne: null } },
};

const view = (user) => ({
  id: user._id,
  name: user.name ?? null,
  email: user.email,
  role: user.role,
  status: stateOf(user),
  joinedAt: user.createdAt,
  lastActiveAt: user.lastActiveAt ?? null,
});

/** Name or email with these letters anywhere, or the account's whole id. */
export function searchFilter(search) {
  if (/^[0-9a-f]{24}$/i.test(search)) return { _id: new mongoose.Types.ObjectId(search) };
  // Every sign that means something in a pattern is taken as the sign itself
  const letters = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  return { $or: [{ name: letters }, { email: letters }] };
}

// A deactivated account is closed, so it needs no attention.
// Provisional definition: the dashboard counts every account, Customers only the parents.
export async function attentionCounts(role = { $in: ACCOUNT_ROLES }) {
  const [pending, suspended] = await Promise.all(
    ["pending", "suspended"].map((state) => User.countDocuments({ role, ...STATE_FILTERS[state] })),
  );
  return { pending, suspended, total: pending + suspended };
}

async function customerCounts() {
  const [accounts, attention] = await Promise.all([
    User.countDocuments(PARENT_ACCOUNTS),
    attentionCounts(PARENT_ACCOUNTS.role),
  ]);
  return { accounts, needAttention: attention.total };
}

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

const userId = (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Account not found");
  return String(req.params.id);
};

/**
 * How many children depend on this account, for its details and to warn before it is closed: a
 * parent's own, or the ones a teacher has. Only the number, never who they are.
 */
export async function childrenOf(user) {
  if (user.role === "teacher") {
    return teachersChildren(user._id);
  }
  if (user.role !== "parent") return 0;
  const families = await Family.distinct("_id", { parentId: user._id });
  return Child.countDocuments({ familyId: { $in: families }, status: { $ne: "archived" } });
}

/**
 * The children a teacher has: assigned to them, or with a weekly lesson booked. A child is assigned
 * only when the first lesson starts (assignAtStart.js), so the bookings count too.
 */
async function teachersChildren(teacherId, session = null) {
  const mine = { teacherId, status: "active" };
  const assigned = await TeacherAssignment.distinct("childId", mine).session(session);
  const booked = await Booking.distinct("childId", mine).session(session);
  return new Set([...assigned, ...booked].map(String)).size;
}

function comingSessions(teacherId) {
  return GroupSession.countDocuments({ teacherId, status: "active", endsAt: { $gt: new Date() } });
}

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

/** The id in the address, when it is not the admin's own account. */
function otherUserId(req) {
  const id = userId(req);
  if (String(req.user._id) === id.toLowerCase()) {
    throw new AppError(409, "You cannot change your own account here");
  }
  return id;
}

/**
 * Runs `work(session)` as one transaction, while the person is still an active admin. Writing on the
 * admin's own account makes two admins who change each other at the same moment wait for each other:
 * the second one is no longer an admin, so one always remains.
 */
export function asActiveAdmin(req, work) {
  return inTransaction(async (session) => {
    const { matchedCount } = await User.updateOne(
      {
        _id: req.user._id,
        role: "platform_admin",
        status: "active",
        emailVerifiedAt: { $ne: null },
        ...(req.user.passwordConfirmedAt
          ? { tokenVersion: req.authenticatedVersion || { $in: [0, null] } }
          : {}),
      },
      { $set: { updatedAt: new Date() } },
      { session },
    );
    if (matchedCount === 0) throw new AppError(403, "Your account is no longer an active admin");
    return work(session);
  });
}

async function namedPlan(parentId) {
  const plan = await planOfParent(parentId);
  return { ...plan, name: nameOf(plan.type) };
}

/**
 * Changes the account from one of the statuses in `from` to another, with a parent's family, and
 * writes it down. Closing it also raises tokenVersion: every device is signed out, and stays so after
 * the account is open again.
 */
async function changeStatus(req, { from, to, action, meta }) {
  const id = otherUserId(req);

  return asActiveAdmin(req, async (session) => {
    const user = await User.findOneAndUpdate(
      { _id: { $eq: id }, status: { $in: from } },
      { $set: { status: to }, ...(to === "active" ? {} : { $inc: { tokenVersion: 1 } }) },
      { returnDocument: "after", session },
    ).select(FIELDS);
    if (!user) {
      const now = await User.findOne({ _id: { $eq: id } })
        .select("status")
        .session(session)
        .lean();
      if (!now) throw new AppError(404, "Account not found");
      throw new AppError(409, `This account is ${now.status}`);
    }
    // A closed family has no access, and its children are hidden from their teachers
    if (user.role === "parent") {
      await Family.updateMany({ parentId: user._id }, { $set: { status: to } }, { session });
    }
    const event = await recordAudit({
      actor: req.user,
      action,
      target: { type: "User", id: user._id },
      meta,
      session,
    });
    return { user, auditId: event._id, auditedAt: event.createdAt };
  });
}

const closing = (change) =>
  async function closeUser(req, res) {
    const meta = { reason: String(req.body.reason) };
    const { user, auditId, auditedAt } = await changeStatus(req, { ...change, meta });
    res
      .status(200)
      .json({ status: "success", user: view(user), auditId, auditedAt, sessionsRevoked: true });
    await mailAccountStatus(user, { kind: change.to, reason: meta.reason, key: String(auditId) });
  };

/** POST /admin/users/:id/suspend, with a reason. Nothing is deleted, and lessons stay booked. */
export const suspendUser = closing({
  from: ["active"],
  to: "suspended",
  action: "user.suspended",
});

/** POST /admin/users/:id/deactivate, with a reason. Closed until an admin activates it. */
export const deactivateUser = closing({
  from: ["active", "suspended"],
  to: "deactivated",
  action: "user.deactivated",
});

/** POST /admin/users/:id/reactivate, for a suspended or a deactivated account */
export async function reactivateUser(req, res) {
  const { user, auditId, auditedAt } = await changeStatus(req, {
    from: ["suspended", "deactivated"],
    to: "active",
    action: "user.reactivated",
  });
  res
    .status(200)
    .json({ status: "success", user: view(user), auditId, auditedAt, sessionsRevoked: false });
  await mailAccountStatus(user, { kind: "reactivated", key: String(auditId) });
}

/**
 * POST /admin/users/:id/delete, with a reason and the account's email typed again: the account and all
 * its personal data, for good, of any role and in any state. A parent's goes with the family and every
 * child, as when the parent does it. What a staff member made for the platform stays, without a name.
 */
export async function deleteUser(req, res) {
  const id = otherUserId(req);
  const reason = String(req.body.reason);
  const find = async (session = null) => {
    const user = await User.findOne({ _id: { $eq: id } })
      .select(FIELDS)
      .session(session)
      .lean();
    if (!user) throw new AppError(404, "Account not found");
    // The admin looked at this account, and it did not change since
    if (user.email !== req.body.email) {
      throw new AppError(409, "This is not the email of the account", "email_mismatch");
    }
    if (user.role === "teacher") await refuseBusyTeacher(user._id, session);
    return user;
  };

  // Everything that can refuse comes before the files, which cannot come back
  const { role } = await find();
  const family =
    role === "parent"
      ? await Family.findOne({ parentId: { $eq: id } })
          .select("_id")
          .lean()
      : null;
  const childIds = family ? await closeFamily(req.app.locals.paypalClient, family._id) : [];
  if (role === "teacher") await removeTeacherPhoto(id);

  const { user, event } = await asActiveAdmin(req, async (session) => {
    const found = await find(session);
    if (found.role !== role) throw new AppError(409, "This account just changed");
    if (family) await deleteFamilyRecords({ familyId: family._id, childIds }, session);
    await deleteUserRecords(found._id, session);
    const written = await recordAudit({
      actor: req.user,
      action: "user.deleted",
      target: { type: "User", id: found._id },
      meta: { reason, fromRole: role },
      session,
    });
    return { user: found, event: written };
  });

  res.status(200).json({
    status: "success",
    auditId: event._id,
    auditedAt: event.createdAt,
    sessionsRevoked: true,
  });
  // The address is only in memory now, and is forgotten after this
  await mailAccountStatus(user, { kind: "removed", reason, key: String(event._id) });
}

/** The account that has this email, in any state: one email is one account on the whole platform. */
const accountWith = (email) =>
  User.findOne({ email: { $eq: String(email) } })
    .select("role status emailVerifiedAt")
    .lean();
const emailInUse = () =>
  new AppError(409, "This email is already used by another account", "email_in_use");

/**
 * POST /admin/users/check-email: whether a new account can have this email, before the admin types
 * their password. In the body and not the address, so no email is in a server's log.
 */
export async function checkEmail(req, res) {
  const user = await accountWith(req.body.email);
  res
    .set("Cache-Control", "no-store")
    .status(200)
    .json({
      status: "success",
      available: !user,
      account: user ? { id: user._id, role: user.role, status: stateOf(user) } : null,
    });
}

// No platform owner principal exists. Never grant this role through an invitation or promotion.
async function denyGrant(req, res, id) {
  const event = await recordAudit({
    actor: req.user,
    action: "access.denied",
    result: "denied",
    target: id ? { type: "User", id } : undefined,
    meta: { toRole: "platform_admin", reason: "owner_required" },
  });
  return res.status(403).json({ status: "fail", error: "owner_required", auditId: event._id });
}

/**
 * POST /admin/users: an account for a teacher or a staff member. Nobody knows its first password, not
 * even the admin: the person sets their own, with the code in their invitation email. If it did not
 * arrive or ran out, the admin sends a new one (resendInvite) or the person asks for one themselves.
 */
export async function createUser(req, res) {
  if (req.body.role === "platform_admin") return denyGrant(req, res);
  const { name, email, role } = req.body;
  if (await accountWith(email)) throw emailInUse();
  // It is replaced by the first real password
  const passwordHash = await bcrypt.hash(randomBytes(32).toString("base64url"), 10);

  let user;
  try {
    user = await asActiveAdmin(req, async (session) => {
      const [made] = await User.create(
        [
          {
            name,
            email: String(email),
            role,
            passwordHash,
            invitedAt: new Date(),
            preferences: { locale: settings.defaultLanguage },
          },
        ],
        { session },
      );
      await recordAudit({
        actor: req.user,
        action: "user.created",
        target: { type: "User", id: made._id },
        meta: { toRole: role },
        session,
      });
      return made;
    });
  } catch (error) {
    // Someone took it a moment ago: the database allows an email once
    if (error.code === 11000) throw emailInUse();
    throw error;
  }

  // The account is saved, so a failed email does not undo it
  let codeSent = true;
  try {
    await sendResetCode(user.email);
  } catch (error) {
    codeSent = false;
    console.error("Failed to send a first password code:", error.message);
  }
  res.status(201).json({ status: "success", user: view(user), codeSent });
}

/**
 * POST /admin/users/:id/invite: a new setup code for a staff member who has no password yet. It
 * changes no access and only goes to the account's own email, so it needs no password.
 */
export async function resendInvite(req, res) {
  const user = await User.findOne({
    _id: { $eq: otherUserId(req) },
    role: { $in: STAFF_ROLES },
  })
    .select("email status invitedAt")
    .lean();
  if (!user) throw new AppError(404, "Account not found");
  if (user.status !== "active" || !user.invitedAt) {
    throw new AppError(409, "This account is not waiting for its first password");
  }
  if (!(await sendResetCode(user.email))) {
    throw new AppError(429, "Too many codes for this account. Try again in an hour");
  }
  await recordAudit({
    actor: req.user,
    action: "user.invite_resent",
    target: { type: "User", id: user._id },
  });
  res.status(200).json({ status: "success" });
}

/** A teacher with children or coming sessions keeps the role, so no family loses a lesson unseen. */
async function refuseBusyTeacher(teacherId, session) {
  const children = await teachersChildren(teacherId, session);
  if (children > 0) {
    throw new AppError(409, `This teacher still has children (${children}). End that first`);
  }
  const sessions = await comingSessions(teacherId).session(session);
  if (sessions > 0) {
    throw new AppError(
      409,
      `This teacher still has group sessions (${sessions}). Cancel them first`,
    );
  }
}

/**
 * PATCH /admin/users/:id/role, between the staff roles. It signs the person out of every device, so
 * no open page keeps what the old role could see.
 */
export async function changeRole(req, res) {
  const id = otherUserId(req);
  const role = String(req.body.role);

  if (role === "platform_admin") return denyGrant(req, res, id);
  const { user, auditId, auditedAt } = await asActiveAdmin(req, async (session) => {
    const before = await User.findOne({ _id: { $eq: id } })
      .select("role")
      .session(session)
      .lean();
    if (!before) throw new AppError(404, "Account not found");
    if (req.body.fromRole && before.role !== req.body.fromRole)
      throw new AppError(409, "Refresh the current role");
    if (!STAFF_ROLES.includes(before.role)) {
      throw new AppError(409, "A parent's account cannot become a staff account");
    }
    if (before.role === role) throw new AppError(409, "This account already has this role");
    if (before.role === "teacher") await refuseBusyTeacher(before._id, session);

    const changed = await User.findOneAndUpdate(
      { _id: before._id },
      { $set: { role }, $inc: { tokenVersion: 1 } },
      { returnDocument: "after", runValidators: true, session },
    ).select(FIELDS);
    const event = await recordAudit({
      actor: req.user,
      action: "role.changed",
      target: { type: "User", id: before._id },
      meta: { fromRole: before.role, toRole: role },
      session,
    });
    return { user: changed, auditId: event._id, auditedAt: event.createdAt };
  });
  res
    .status(200)
    .json({ status: "success", user: view(user), auditId, auditedAt, sessionsRevoked: true });
}
