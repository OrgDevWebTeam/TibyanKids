// The platform admin's Users page (FR-ADM-001): find an account, suspend it and open it again, make
// an account for a teacher or a staff member, and change their role. Every change is written to the
// audit log in the same transaction: no change without its audit event. An account is never deleted
// here, and no child is listed: a child has no account of their own.
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import GroupSession from "../Models/GroupSession.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import User from "../Models/User.js";
import { invalidInput } from "../middlewares/validate.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { sendResetCode } from "./passwordResetController.js";
import { CUSTOMER_ROLES, listUsersQuery } from "../validations/adminUserValidation.js";

const FIELDS = "name email role status emailVerifiedAt createdAt";

/** suspended, pending (the email is not verified, so they cannot sign in yet) or active. */
function stateOf(user) {
  if (user.status === "suspended") return "suspended";
  return user.emailVerifiedAt ? "active" : "pending";
}

const STATE_FILTERS = {
  suspended: { status: "suspended" },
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
});

/** Name or email with these letters anywhere, or the account's whole id. */
function searchFilter(search) {
  if (/^[0-9a-f]{24}$/i.test(search)) return { _id: new mongoose.Types.ObjectId(search) };
  // Every sign that means something in a pattern is taken as the sign itself
  const letters = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  return { $or: [{ name: letters }, { email: letters }] };
}

// Provisional dashboard definition, scoped to accounts managed by Customers.
export async function attentionCounts() {
  const role = { $in: CUSTOMER_ROLES };
  const [pending, suspended] = await Promise.all(
    ["pending", "suspended"].map((state) => User.countDocuments({ role, ...STATE_FILTERS[state] })),
  );
  return { pending, suspended, total: pending + suspended };
}

async function customerCounts() {
  const [accounts, attention] = await Promise.all([
    User.countDocuments({ role: { $in: CUSTOMER_ROLES } }),
    attentionCounts(),
  ]);
  return { accounts, needAttention: attention.total };
}

/** GET /admin/users?search=&role=&status=&page=&limit=, the newest accounts first. */
export async function listUsers(req, res) {
  const query = listUsersQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { search, role, status, page, limit, scope } = query.data;
  const customers = scope === "customers";
  const roles =
    role === "admin"
      ? CUSTOMER_ROLES.filter((r) => r !== "parent" && r !== "teacher")
      : CUSTOMER_ROLES;

  const filter = {
    ...(search ? searchFilter(String(search)) : {}),
    ...(role && role !== "admin"
      ? { role: { $eq: String(role) } }
      : customers
        ? { role: { $in: roles } }
        : {}),
    ...(status ? STATE_FILTERS[status] : {}),
  };
  const [users, total, counts] = await Promise.all([
    User.find(filter)
      .select(FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
    customers ? customerCounts() : null,
  ]);
  res
    .set("Cache-Control", "no-store")
    .status(200)
    .json({
      status: "success",
      total,
      page,
      pages: Math.ceil(total / limit),
      ...counts,
      users: users.map(view),
    });
}

const userId = (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Account not found");
  return String(req.params.id);
};

/**
 * How many children depend on this account, to warn before it is suspended: a parent's own, or the
 * ones assigned to a teacher. Only the number, never who they are.
 */
async function childrenOf(user) {
  if (user.role === "teacher") {
    return TeacherAssignment.countDocuments({ teacherId: user._id, status: "active" });
  }
  if (user.role !== "parent") return 0;
  const families = await Family.distinct("_id", { parentId: user._id });
  return Child.countDocuments({ familyId: { $in: families }, status: { $ne: "archived" } });
}

/** GET /admin/users/:id */
export async function getUser(req, res) {
  const user = await User.findOne({ _id: { $eq: userId(req) } })
    .select(FIELDS)
    .lean();
  if (!user) throw new AppError(404, "Account not found");
  res
    .set("Cache-Control", "no-store")
    .status(200)
    .json({
      status: "success",
      user: { ...view(user), children: await childrenOf(user) },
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
function asActiveAdmin(req, work) {
  return inTransaction(async (session) => {
    const { matchedCount } = await User.updateOne(
      {
        _id: req.user._id,
        role: "platform_admin",
        status: "active",
        emailVerifiedAt: { $ne: null },
      },
      { $set: { updatedAt: new Date() } },
      { session },
    );
    if (matchedCount === 0) throw new AppError(403, "Your account is no longer an active admin");
    return work(session);
  });
}

/**
 * Changes the account from one status to the other, with a parent's family, and writes it down.
 * Suspending also raises tokenVersion: every device is signed out, and stays so after the account is
 * open again.
 */
async function changeStatus(req, { from, to, action, meta }) {
  const id = otherUserId(req);

  return asActiveAdmin(req, async (session) => {
    const user = await User.findOneAndUpdate(
      { _id: { $eq: id }, status: from },
      { $set: { status: to }, ...(to === "suspended" ? { $inc: { tokenVersion: 1 } } : {}) },
      { returnDocument: "after", session },
    ).select(FIELDS);
    if (!user) {
      if (!(await User.exists({ _id: { $eq: id } }).session(session))) {
        throw new AppError(404, "Account not found");
      }
      throw new AppError(409, `This account is already ${to}`);
    }
    // A suspended family has no access, and its children are hidden from their teachers
    if (user.role === "parent") {
      await Family.updateMany({ parentId: user._id }, { $set: { status: to } }, { session });
    }
    await recordAudit({
      actor: req.user,
      action,
      target: { type: "User", id: user._id },
      meta,
      session,
    });
    return user;
  });
}

/** POST /admin/users/:id/suspend, with a reason. Nothing is deleted, and lessons stay booked. */
export async function suspendUser(req, res) {
  const user = await changeStatus(req, {
    from: "active",
    to: "suspended",
    action: "user.suspended",
    meta: { reason: String(req.body.reason) },
  });
  res.status(200).json({ status: "success", user: view(user) });
}

/** POST /admin/users/:id/reactivate */
export async function reactivateUser(req, res) {
  const user = await changeStatus(req, {
    from: "suspended",
    to: "active",
    action: "user.reactivated",
  });
  res.status(200).json({ status: "success", user: view(user) });
}

/**
 * POST /admin/users: an account for a teacher or a staff member. Nobody knows its first password, not
 * even the admin: the person sets their own, with a code sent to their email. If the code did not
 * arrive or ran out, they ask for a new one with "Forgot password".
 */
export async function createUser(req, res) {
  const { name, email, role } = req.body;
  // It is replaced by the first real password
  const passwordHash = await bcrypt.hash(randomBytes(32).toString("base64url"), 10);

  let user;
  try {
    user = await asActiveAdmin(req, async (session) => {
      const [made] = await User.create(
        [{ name, email: String(email), role, passwordHash, invitedAt: new Date() }],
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
    if (error.code === 11000) {
      throw new AppError(409, "This email is already used by another account");
    }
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

/** A teacher with children or coming sessions keeps the role, so no family loses a lesson unseen. */
async function refuseBusyTeacher(teacherId, session) {
  const children = await TeacherAssignment.countDocuments({ teacherId, status: "active" }).session(
    session,
  );
  if (children > 0) {
    throw new AppError(409, `This teacher still has children (${children}). End that first`);
  }
  const sessions = await GroupSession.countDocuments({
    teacherId,
    status: "active",
    endsAt: { $gt: new Date() },
  }).session(session);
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

  const user = await asActiveAdmin(req, async (session) => {
    const before = await User.findOne({ _id: { $eq: id } })
      .select("role")
      .session(session)
      .lean();
    if (!before) throw new AppError(404, "Account not found");
    if (before.role === "parent") {
      throw new AppError(409, "A parent's account cannot become a staff account");
    }
    if (before.role === role) throw new AppError(409, "This account already has this role");
    if (before.role === "teacher") await refuseBusyTeacher(before._id, session);

    const changed = await User.findOneAndUpdate(
      { _id: before._id },
      { $set: { role }, $inc: { tokenVersion: 1 } },
      { returnDocument: "after", runValidators: true, session },
    ).select(FIELDS);
    await recordAudit({
      actor: req.user,
      action: "role.changed",
      target: { type: "User", id: before._id },
      meta: { fromRole: before.role, toRole: role },
      session,
    });
    return changed;
  });
  res.status(200).json({ status: "success", user: view(user) });
}
