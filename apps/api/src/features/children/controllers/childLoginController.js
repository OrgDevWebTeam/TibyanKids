// A child signs in on their own device by scanning a QR on the parent's screen. The QR holds a code
// that works once, for 1 hour. The login it gives is the child's own: it reaches only this child
// and only the child's screens (src/shared/security/childAccess.js).
import { isChildLocked } from "../../billing/services/planLimits.js";
import AppError from "../../../shared/AppError.js";
import Child from "../models/Child.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import {
  NO_LOGIN_CODE,
  codeNow,
  createLoginCode,
  hashLoginCode,
} from "../../../shared/security/childLogin.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { signChildToken } from "../../../shared/security/token.js";

/** `secondsLeft` too, so a device whose clock is wrong still knows when to ask again. */
const showCode = (res, status, code, expiresAt) =>
  res
    .set("Cache-Control", "no-store")
    .status(status)
    .json({
      status: "success",
      code,
      expiresAt,
      secondsLeft: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
    });

/**
 * POST /children/:id/child-login: the code for the QR. The same one until it is used or its hour is
 * over, so every screen of the parent shows a code that works; then a new one (201).
 */
export async function createChildLogin(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }

  const now = await Child.findById(child._id)
    .select("+loginCodeHash +loginCodeSealed +loginCodeExpiresAt")
    .lean();
  const current = codeNow(now);
  if (current) return showCode(res, 200, current, now.loginCodeExpiresAt);

  const { code, fields } = createLoginCode();
  // The audit event first: no way into a child's account without it
  await recordAudit({
    actor: req.user,
    action: "child.login_created",
    target: { type: "Child", id: child._id },
  });
  // Only over the code that was read: of two screens asking together, both show the first one's
  const saved = await Child.updateOne(
    { _id: child._id, loginCodeHash: now.loginCodeHash ?? { $exists: false } },
    { $set: fields },
  );
  if (saved.matchedCount === 0) return createChildLogin(req, res);
  showCode(res, 201, code, fields.loginCodeExpiresAt);
}

/** DELETE /children/:id/child-login: ends the QR and signs the child out on every device. */
export async function endChildLogins(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  await Child.updateOne({ _id: child._id }, { $inc: { loginVersion: 1 }, $unset: NO_LOGIN_CODE });
  await recordAudit({
    actor: req.user,
    action: "child.signed_out",
    target: { type: "Child", id: child._id },
  });
  res.status(204).end();
}

/** POST /auth/child-login, without a login: the code from the QR. Every refusal is the same. */
export async function childLogin(req, res) {
  const refuse = () =>
    res.status(401).json({
      status: "fail",
      message: "This code is not valid any more. Ask your parent for a new one",
    });

  // Found and used up in one step, so a code opens one device only
  const child = await Child.findOneAndUpdate(
    {
      loginCodeHash: { $eq: hashLoginCode(req.body.code) },
      loginCodeExpiresAt: { $gt: new Date() },
      status: "active",
    },
    { $unset: NO_LOGIN_CODE },
    { returnDocument: "after" },
  ).select("+loginVersion +photoKey");
  if (!child || !(await ConsentRecord.hasActiveConsent(child._id))) return refuse();
  if (await isChildLocked(child._id, child.familyId)) return refuse();

  const family = await Family.findOne({ _id: child.familyId, status: "active" }).lean();
  const parent =
    family &&
    (await User.findOne({ _id: family.parentId, role: "parent", status: "active" }).select(
      "tokenVersion",
    ));
  if (!parent) return refuse();

  await recordAudit({
    actor: { _id: parent._id, role: "child" },
    action: "child.signed_in",
    target: { type: "Child", id: child._id },
  });
  const { token, expiresAt } = signChildToken(parent, child);
  res.status(200).json({
    status: "success",
    token,
    expiresAt,
    child: {
      id: child._id,
      name: child.name,
      nickname: child.nickname ?? null,
      gender: child.gender ?? null,
      avatarId: child.avatarId,
      ageBand: child.ageBand,
      homeLanguage: child.homeLanguage,
      hasPhoto: child.hasPhoto,
    },
  });
}
