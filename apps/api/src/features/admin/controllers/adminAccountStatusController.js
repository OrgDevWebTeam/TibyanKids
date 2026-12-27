import AppError from "../../../shared/AppError.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { mailAccountStatus } from "../../../shared/email/accountMails.js";
import { recordAudit } from "../../../shared/security/audit.js";
import {
  closeFamily,
  deleteFamilyRecords,
  deleteUserRecords,
  removeTeacherPhoto,
} from "../../accounts/services/deleteAccount.js";
import {
  FIELDS,
  view,
  otherUserId,
  asActiveAdmin,
  refuseBusyTeacher,
} from "../services/adminUsers.js";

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
