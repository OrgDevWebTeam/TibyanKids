// A platform admin confirms a high-risk change (docs/contracts/admin-reauthentication.md): the password
// and a one-time confirmation that fits only this change. A parent uses confirmPassword.js.
import bcrypt from "bcrypt";
import { createHash, randomBytes } from "node:crypto";
import User from "../../features/accounts/models/User.js";
import { AdminConfirmation, AdminAttempts } from "../../features/admin/models/AdminConfirmation.js";
import { recordAudit } from "../security/audit.js";
import { settings } from "../settings/platformSettings.js";
const limit = 10,
  windowMs = 15 * 60 * 1000;
/** The fingerprint of a text. */
const hash = (value) => createHash("sha256").update(value).digest("hex");
// Bind wire values before validation normalizes dates and defaults.
function binding(req, path, values) {
  return hash(
    JSON.stringify([
      req.user._id,
      req.headers.authorization,
      path,
      Object.keys(values)
        .sort()
        .map((key) => [key, values[key]]),
    ]),
  );
}
/** Answers 429 after too many wrong passwords. */
async function locked(req, res) {
  const current = await AdminAttempts.findOne({
    _id: req.user._id,
    failures: { $gte: limit },
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!current) return false;
  const retryAfter = Math.max(1, Math.ceil((current.expiresAt - Date.now()) / 1000));
  res
    .set("Retry-After", String(retryAfter))
    .status(429)
    .json({ status: "fail", error: "confirmation_locked", retryAfter });
  return true;
}
/** Keeps what the admin is about to do, until they type their password. */
export async function startConfirmation(req, res) {
  res.set("Cache-Control", "no-store");
  if (await locked(req, res)) return;
  const { path, values } = req.body ?? {};
  if (
    typeof path !== "string" ||
    !/^\/(users(\/export|\/[a-f\d]{24}\/(role|suspend|deactivate|reactivate|delete))?|audit-events\/export|recovery\/[a-f\d]{24}\/confirm|settings(\/email)?|plans|payments|emails\/news|revenue\/payments\/[a-f\d]{24}\/refund|coupons(\/[a-f\d]{24}\/(turn-off|turn-on|delete))?|subscriptions\/[a-f\d]{24}\/(plan|cancel))$/i.test(
      path,
    ) ||
    !values ||
    typeof values !== "object" ||
    Array.isArray(values) ||
    "password" in values ||
    "confirmationId" in values
  )
    return res.status(400).json({ error: "invalid_confirmation" });
  const confirmationId = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + settings.reauthMinutes * 60 * 1000);
  await AdminConfirmation.create({
    _id: hash(confirmationId),
    binding: binding(req, path, values),
    expiresAt,
  });
  return res
    .status(201)
    .json({ confirmationId, expiresAt, remainingMs: Math.max(0, expiresAt - Date.now()) });
}
/** Counts the tries before the password is checked. */
export async function reauthLimiter(req, res, next) {
  res.set("Cache-Control", "no-store");
  if (await locked(req, res)) return;
  const { confirmationId, password, ...values } = req.body ?? {};
  req.body = { ...values, password };
  req.confirmation = {
    _id: hash(typeof confirmationId === "string" ? confirmationId : ""),
    binding: binding(req, req.path, values),
  };
  next();
}
// Keep the wrong-password budget across sessions and workers. Only the tenth failure starts a full lock.
async function failed(req, res) {
  const now = new Date(),
    end = new Date(now.getTime() + windowMs);
  const active = { $gt: ["$expiresAt", now] };
  const attempts = await AdminAttempts.findOneAndUpdate(
    { _id: req.user._id },
    [
      {
        $set: {
          failures: { $cond: [active, { $min: [limit, { $add: ["$failures", 1] }] }, 1] },
          expiresAt: {
            $cond: [{ $and: [active, { $ne: ["$failures", limit - 1] }] }, "$expiresAt", end],
          },
        },
      },
    ],
    { upsert: true, returnDocument: "after", updatePipeline: true },
  );
  const remaining = limit - attempts.failures;
  await recordAudit({
    actor: req.user,
    action: "access.denied",
    result: "denied",
    meta: {
      reason: "wrong password: " + req.method + " " + req.baseUrl + (remaining ? "" : " (locked)"),
    },
  });
  return res.status(403).json({
    status: "fail",
    error: "wrong_password",
    remaining,
    lockSeconds: windowMs / 1000,
    ...(remaining
      ? {}
      : { retryAfter: Math.max(1, Math.ceil((attempts.expiresAt - Date.now()) / 1000)) }),
  });
}
/** Goes on only with the admin's password, for exactly what was kept. */
export default async function confirmAdminPassword(req, res, next) {
  const { password, ...body } = req.body;
  req.body = body;
  const valid = () => ({ ...req.confirmation, expiresAt: { $gt: new Date() } });
  const expired = () => res.status(409).json({ status: "fail", error: "confirmation_expired" });
  if (!(await AdminConfirmation.exists(valid()))) return expired();
  const admin = {
    _id: req.user._id,
    role: "platform_admin",
    status: "active",
    emailVerifiedAt: { $ne: null },
    tokenVersion: req.authenticatedVersion || { $in: [0, null] },
  };
  const user = await User.findOne(admin).select("+passwordHash").lean();
  if (!user) return res.status(403).json({ error: "forbidden" });
  if (!(await bcrypt.compare(password, user.passwordHash))) return failed(req, res);
  if (await locked(req, res)) return;
  if (!(await User.exists({ ...admin, passwordHash: user.passwordHash })))
    return res.status(403).json({ error: "forbidden" });
  if (!(await AdminConfirmation.findOneAndDelete(valid()))) return expired();
  req.user.passwordConfirmedAt = new Date();
  return next();
}
