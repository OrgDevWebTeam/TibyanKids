// A child signs in on their own device by scanning a QR on the parent's screen. The QR holds a code
// that works once, for 5 minutes. The login it gives is the child's own: it reaches only this child
// and only the child's screens (src/utils/childAccess.js).
import AppError from "../utils/AppError.js";
import Child from "../Models/Child.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import Family from "../Models/Family.js";
import User from "../Models/User.js";
import { recordAudit } from "../utils/audit.js";
import { createLoginCode, hashLoginCode } from "../utils/childLogin.js";
import { findMyChild } from "../utils/findMyChild.js";
import { signChildToken } from "../utils/token.js";

/** POST /children/:id/child-login: the code for the QR. A new one replaces the one before it. */
export async function createChildLogin(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }

  const { code, fields } = createLoginCode();
  // The audit event first: no way into a child's account without it
  await recordAudit({
    actor: req.user,
    action: "child.login_created",
    target: { type: "Child", id: child._id },
  });
  await Child.updateOne({ _id: child._id }, { $set: fields });
  res.status(201).json({ status: "success", code, expiresAt: fields.loginCodeExpiresAt });
}

/** DELETE /children/:id/child-login: ends the QR and signs the child out on every device. */
export async function endChildLogins(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  await Child.updateOne(
    { _id: child._id },
    { $inc: { loginVersion: 1 }, $unset: { loginCodeHash: "", loginCodeExpiresAt: "" } },
  );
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
    { $unset: { loginCodeHash: "", loginCodeExpiresAt: "" } },
    { returnDocument: "after" },
  ).select("+loginVersion +photoKey");
  if (!child || !(await ConsentRecord.hasActiveConsent(child._id))) return refuse();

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
