// A parent's own family data (BE-13, SEC-015). The family always comes from loadFamily, never from
// the request, so no parameter can point at another family.
import bcrypt from "bcrypt";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import User from "../Models/User.js";
import ContentReport from "../Models/ContentReport.js";
import RecoveryCase from "../Models/RecoveryCase.js";
import SupportFlag from "../Models/SupportFlag.js";
import { CHILD_DATA } from "../privacy/childData.js";
import BillingAccount from "../Models/BillingAccount.js";
import { CouponUse } from "../Models/Coupon.js";
import Payment from "../Models/Payment.js";
import { forgetBilling } from "../billing/forgetBilling.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { deleteChildData, removeChildFiles } from "../privacy/deleteChildData.js";

// Raised when the shape of the file changes, so an old file can be told apart from a new one
const EXPORT_VERSION = 1;

/**
 * GET /api/v1/families/me/export: everything the app holds about the parent's account, family and
 * children, as one JSON file. No secrets: password, PIN and verification hashes and the file names
 * of photos and recordings are select: false in the models, and the hide lists of CHILD_DATA leave
 * them out again, in case a model changes.
 */
export async function exportFamilyData(req, res) {
  // tokenVersion is how the app ends old logins, not data about the parent
  const account = await User.findById(req.user._id)
    .select("+lastActiveAt +recentPlaces -tokenVersion")
    .lean();
  // Archived children too: their data still exists, so it belongs in the file
  const children = await Child.find({ familyId: req.family._id })
    .select("+faithLessonId +characterLessonId")
    .lean();
  const childIds = children.map((child) => child._id);

  // Every collection of child data, from the one list. The ids come from the database.
  const data = {};
  for (const { Model, hide } of CHILD_DATA) {
    data[Model.modelName] = await Model.find({ childId: { $in: childIds } })
      .select(hide.map((field) => `-${field}`).join(" "))
      .lean();
  }

  // The parent's own notifications, about no child: the loop above only finds those of a child
  const notifications = await Notification.find({ userId: req.user._id, childId: null }).lean();

  // Include the parent's general reports as well as reports about specific content.
  const contentReports = await ContentReport.find({
    $or: [{ reporterId: req.user._id }, { familyId: req.family._id }],
  })
    .select("contentId reason details reference type subject description problem status createdAt")
    .lean();

  // PayPal's own keys are select: false: they are how we charge, not data about the parent
  const billing = await BillingAccount.findOne({ familyId: req.family._id }).lean();
  const payments = await Payment.find({ familyId: req.family._id }).lean();

  // Before sending: if this fails, nothing leaves without being written down (SEC-007)
  await recordAudit({
    actor: req.user,
    action: "family.data_exported",
    target: { type: "Family", id: req.family._id },
  });

  res.set("Content-Disposition", 'attachment; filename="tibyan-family-data.json"');
  res.json({
    exportVersion: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    account,
    family: req.family.toObject(),
    children,
    data,
    notifications,
    contentReports,
    billing,
    payments,
  });
}

/**
 * DELETE /api/v1/families/me: deletes the parent's account, the family, every child (archived ones
 * too) and all their data, for good. The parent's password is asked again, so an open session left
 * on a shared device cannot do it; or their Google account (confirmGoogle.js). The files go first, then everything else in one transaction.
 * Only the audit log (ids only) and the consent records remain. The old token stops working on its
 * own: authenticate no longer finds the user.
 */
export async function deleteFamily(req, res) {
  const user = await User.findById(req.user._id).select("+passwordHash");
  // 403 and not 401: the web app treats a 401 as "signed out"
  if (!req.confirmedWithGoogle && !(await bcrypt.compare(req.body.password, user.passwordHash))) {
    return res.status(403).json({ status: "fail", message: "The password is incorrect" });
  }

  const children = await Child.find({ familyId: req.family._id }).select("_id").lean();
  const childIds = children.map((child) => child._id);

  // Their PayPal account is forgotten first: nobody is charged for an account that is gone
  if (!(await forgetBilling(req.app.locals.paypalClient, req.family._id))) {
    return res
      .status(503)
      .json({ status: "fail", message: "Could not close the payments, try again" });
  }

  // If this stops halfway, every record is still there and the parent can try again
  for (const childId of childIds) {
    if (!(await removeChildFiles(childId))) {
      return res
        .status(503)
        .json({ status: "fail", message: "Could not delete the recordings, try again" });
    }
  }

  await inTransaction(async (session) => {
    await deleteChildData(childIds, session);
    // The parent's own notifications, about no child
    await Notification.deleteMany({ userId: user._id }, { session });
    // Their content reports stay, without who wrote them or the text they typed
    await ContentReport.updateMany(
      { reporterId: user._id },
      { $unset: { reporterId: "" }, $set: { details: "" } },
      { session },
    );
    await ContentReport.updateMany(
      { familyId: req.family._id },
      { $unset: { familyId: "", problem: "", subject: "", description: "" } },
      { session },
    );
    // A recovery that was open ends, without the new address it held
    await RecoveryCase.updateMany(
      { userId: user._id, status: "active" },
      { $set: { status: "stopped" }, $unset: { newEmail: "" }, $inc: { version: 1 } },
      { session },
    );
    // The team's flags stay, without where the account was used
    await SupportFlag.updateMany(
      { targetType: "User", targetId: user._id },
      { $unset: { places: "" } },
      { session },
    );
    await BillingAccount.deleteOne({ familyId: req.family._id }, { session });
    // The coupon still counts it, without who it was
    await CouponUse.deleteMany({ familyId: req.family._id }, { session });
    // The payments stay for the accounts, without who paid
    await Payment.updateMany(
      { familyId: req.family._id },
      { $unset: { familyId: "", billedTo: "", paidWith: "" } },
      { session },
    );
    await Family.deleteOne({ _id: req.family._id }, { session });
    await User.deleteOne({ _id: user._id }, { session });
    await recordAudit({
      actor: req.user,
      action: "family.deleted",
      target: { type: "Family", id: req.family._id },
      session,
    });
  });

  res.status(200).json({ status: "success", message: "Account deleted" });
}
