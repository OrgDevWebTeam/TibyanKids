// Deletes an account for good, whoever asked: the parent themselves (familyDataController.js) or a
// platform admin (adminUserController.js). Both go through here, so they leave the same things behind:
// the audit log (ids only), the consent records, and payments and reports without who they were from.
import AppError from "../utils/AppError.js";
import BillingAccount from "../Models/BillingAccount.js";
import Child from "../Models/Child.js";
import ContentReport from "../Models/ContentReport.js";
import { CouponUse } from "../Models/Coupon.js";
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import Payment from "../Models/Payment.js";
import RecoveryCase from "../Models/RecoveryCase.js";
import SupportFlag from "../Models/SupportFlag.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherProfile from "../Models/TeacherProfile.js";
import User from "../Models/User.js";
import { forgetBilling } from "../billing/forgetBilling.js";
import { profilePhotos } from "../utils/profilePhotos.js";
import { deleteChildData, removeChildFiles } from "./deleteChildData.js";

/**
 * The part that cannot be undone by a transaction, so it goes first: PayPal forgets the family, and
 * the files of its children are removed. If it stops halfway every record is still there, and it can
 * be tried again. Throws 503 then.
 * @returns the ids of the children, for deleteFamilyRecords
 */
export async function closeFamily(paypalClient, familyId) {
  // Nobody is charged for an account that is gone
  if (!(await forgetBilling(paypalClient, familyId))) {
    throw new AppError(503, "Could not close the payments, try again", "payments_open");
  }
  const childIds = await Child.distinct("_id", { familyId });
  for (const childId of childIds) {
    if (!(await removeChildFiles(childId))) {
      throw new AppError(503, "Could not delete the recordings, try again", "files_left");
    }
  }
  return childIds;
}

/** Everything of the family but the account itself. Call it in a transaction, after closeFamily. */
export async function deleteFamilyRecords({ familyId, childIds }, session) {
  await deleteChildData(childIds, session);
  await ContentReport.updateMany(
    { familyId },
    { $unset: { familyId: "", problem: "", subject: "", description: "" } },
    { session },
  );
  await BillingAccount.deleteOne({ familyId }, { session });
  // The coupon still counts it, without who it was
  await CouponUse.deleteMany({ familyId }, { session });
  // The payments stay for the accounts, without who paid
  await Payment.updateMany(
    { familyId },
    { $unset: { familyId: "", billedTo: "", paidWith: "" } },
    { session },
  );
  await Family.deleteOne({ _id: familyId }, { session });
}

/** The account and what is only about the person, of any role. Call it in a transaction. */
export async function deleteUserRecords(userId, session) {
  // Their own notifications, about no child
  await Notification.deleteMany({ userId }, { session });
  // Their content reports stay, without who wrote them or the text they typed
  await ContentReport.updateMany(
    { reporterId: userId },
    { $unset: { reporterId: "" }, $set: { details: "" } },
    { session },
  );
  // A recovery that was open ends, without the new address it held
  await RecoveryCase.updateMany(
    { userId, status: "active" },
    { $set: { status: "stopped" }, $unset: { newEmail: "" }, $inc: { version: 1 } },
    { session },
  );
  // The team's flags stay, without where the account was used
  await SupportFlag.updateMany(
    { targetType: "User", targetId: userId },
    { $unset: { places: "" } },
    { session },
  );
  await TeacherProfile.deleteOne({ teacherId: userId }, { session });
  await TeacherAvailability.deleteOne({ teacherId: userId }, { session });
  await User.deleteOne({ _id: userId }, { session });
}

/** A teacher's picture. The file first: if this fails, we still know its name. */
export async function removeTeacherPhoto(teacherId) {
  const profile = await TeacherProfile.findOne({ teacherId }).select("+photoKey").lean();
  if (profile?.photoKey) await profilePhotos.remove(profile.photoKey);
}
