import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import Booking from "../../teaching/models/Booking.js";
import GroupSession from "../../teaching/models/GroupSession.js";
import TeacherAssignment from "../../teaching/models/TeacherAssignment.js";
import User from "../../accounts/models/User.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { ACCOUNT_ROLES } from "../validation/adminUserValidation.js";

export const TERMS = " termsAcceptedVersion termsAcceptedAt childConsentAt";
export const FIELDS = "name email role status emailVerifiedAt createdAt lastActiveAt";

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

export const view = (user) => ({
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

export const userId = (req) => {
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

export function comingSessions(teacherId) {
  return GroupSession.countDocuments({ teacherId, status: "active", endsAt: { $gt: new Date() } });
}

/** The id in the address, when it is not the admin's own account. */
export function otherUserId(req) {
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

/** A teacher with children or coming sessions keeps the role, so no family loses a lesson unseen. */
export async function refuseBusyTeacher(teacherId, session) {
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
