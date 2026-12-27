// How many automatic emails of one kind went out on one day, for the Emails page of the platform admin
// (docs/contracts/admin-emails.md). Only numbers: no address, no account and no text.
import mongoose from "mongoose";

/** Every automatic email of the platform. What an admin writes is counted in ProductNews. */
export const EMAIL_KINDS = Object.freeze([
  "verification",
  "password_reset",
  "staff_invite",
  "admin_code",
  "account_recovered",
  "email_change",
  "account_status",
  "lesson_booked",
  "lesson_notice",
  "lesson_starting",
  "receipt",
  "refund",
  "payment_failed",
  "plan_notice",
]);
const KEPT_DAYS = 90;

const emailTallySchema = new mongoose.Schema({
  // The start of the day, in UTC
  day: { type: Date, required: true },
  kind: { type: String, enum: EMAIL_KINDS, required: true },
  sent: { type: Number, min: 0, default: 0 },
  failed: { type: Number, min: 0, default: 0 },
  lastSentAt: { type: Date, default: null },
});
emailTallySchema.index({ day: 1, kind: 1 }, { unique: true });
emailTallySchema.index({ day: 1 }, { expireAfterSeconds: KEPT_DAYS * 24 * 60 * 60 });

export default mongoose.model("EmailTally", emailTallySchema);
