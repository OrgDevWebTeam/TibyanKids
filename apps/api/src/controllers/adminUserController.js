// The platform admin's Users page (FR-ADM-001): find an account, suspend it and open it again. Every
// change is written to the audit log in the same transaction: no change without its audit event.
// An account is never deleted here, and no child is listed: a child has no account of their own.
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import User from "../Models/User.js";
import { invalidInput } from "../middlewares/validate.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { listUsersQuery } from "../validations/adminUserValidation.js";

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

/** GET /admin/users?search=&role=&status=&page=&limit=, the newest accounts first. */
export async function listUsers(req, res) {
  const query = listUsersQuery.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);
  const { search, role, status, page, limit } = query.data;

  const filter = {
    ...(search ? searchFilter(String(search)) : {}),
    ...(role ? { role: { $eq: String(role) } } : {}),
    ...(status ? STATE_FILTERS[status] : {}),
  };
  const [users, total] = await Promise.all([
    User.find(filter)
      .select(FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  res.status(200).json({
    status: "success",
    total,
    page,
    pages: Math.ceil(total / limit),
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
  res.status(200).json({
    status: "success",
    user: { ...view(user), children: await childrenOf(user) },
  });
}

/**
 * Changes the account from one status to the other, with a parent's family, and writes it down.
 * Suspending also raises tokenVersion: every device is signed out, and stays so after the account is
 * open again.
 */
async function changeStatus(req, { from, to, action, meta }) {
  const id = userId(req);
  if (String(req.user._id) === id.toLowerCase()) {
    throw new AppError(409, "You cannot change your own account here");
  }

  return inTransaction(async (session) => {
    // Writing on the admin's own account makes two admins who suspend each other at the same moment
    // wait for each other: the second one is no longer active, so one admin always remains
    const { matchedCount } = await User.updateOne(
      { _id: req.user._id, role: "platform_admin", status: "active" },
      { $set: { updatedAt: new Date() } },
      { session },
    );
    if (matchedCount === 0) throw new AppError(403, "Your account is no longer active");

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
