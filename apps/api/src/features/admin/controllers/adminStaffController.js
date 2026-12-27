import { settings } from "../../../shared/settings/platformSettings.js";
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import AppError from "../../../shared/AppError.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { sendResetCode } from "../../accounts/controllers/passwordResetController.js";
import { STAFF_ROLES } from "../validation/adminUserValidation.js";
import {
  FIELDS,
  stateOf,
  view,
  otherUserId,
  asActiveAdmin,
  refuseBusyTeacher,
} from "../services/adminUsers.js";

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
